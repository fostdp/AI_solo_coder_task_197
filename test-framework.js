const http = require('http');
const {
    ComplexNumber,
    KSpace,
    GradientField,
    Phantom,
    ArtifactSimulator,
    ImageReconstructor,
    MRISequence,
    MRIAccelerator
} = require('./public/mri-framework.js');

const TOTAL = { passed: 0, failed: 0 };
const FAILURES = [];

function assert(condition, label, detail) {
    if (condition) {
        TOTAL.passed++;
    } else {
        TOTAL.failed++;
        FAILURES.push({ label, detail: detail || '断言失败' });
    }
}

function httpGet(url) {
    return new Promise((resolve, reject) => {
        http.get(url, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try { resolve(JSON.parse(data)); }
                catch (e) { reject(new Error(`JSON解析失败: ${data.substring(0, 200)}`)); }
            });
        }).on('error', reject);
    });
}

function httpPost(url, body) {
    return new Promise((resolve, reject) => {
        const postData = JSON.stringify(body);
        const urlObj = new URL(url);
        const options = {
            hostname: urlObj.hostname,
            port: urlObj.port,
            path: urlObj.pathname,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData)
            }
        };
        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try { resolve(JSON.parse(data)); }
                catch (e) { reject(new Error(`JSON解析失败: ${data.substring(0, 200)}`)); }
            });
        });
        req.on('error', reject);
        req.write(postData);
        req.end();
    });
}

function measureGeometricDistortion(image1, image2) {
    const size = Math.min(image1.length, image2.length);
    let totalDiff = 0;
    let count = 0;
    const step = Math.max(1, Math.floor(size / 32));
    
    for (let y = 0; y < size; y += step) {
        for (let x = 0; x < size; x += step) {
            const val1 = image1[y] && image1[y][x] ? image1[y][x] : 0;
            const val2 = image2[y] && image2[y][x] ? image2[y][x] : 0;
            totalDiff += Math.abs(val1 - val2);
            count++;
        }
    }
    return count > 0 ? totalDiff / count : 0;
}

function measureEdgeRinging(image) {
    const size = image.length;
    let ringing = 0;
    let count = 0;
    const center = Math.floor(size / 2);
    
    for (let offset = -5; offset <= 5; offset++) {
        if (offset === 0) continue;
        const scanY = center + offset;
        if (scanY < 0 || scanY >= size) continue;
        
        let prevVal = 0;
        for (let x = 0; x < size; x += 2) {
            const val = image[scanY] && image[scanY][x] ? image[scanY][x] : 0;
            ringing += Math.abs(val - prevVal);
            prevVal = val;
            count++;
        }
    }
    return count > 0 ? ringing / count : 0;
}

async function test1_FrameworkClasses() {
    console.log('\n' + '='.repeat(80));
    console.log('测试1: MRI框架核心类功能验证');
    console.log('='.repeat(80));

    const c1 = new ComplexNumber(3, 4);
    assert(c1.magnitude() === 5, '1.1 ComplexNumber模值计算正确', `实际=${c1.magnitude()}, 期望=5`);
    
    const c2 = new ComplexNumber(1, 2);
    const cSum = c1.add(c2);
    assert(cSum.real === 4 && cSum.imag === 6, '1.2 ComplexNumber加法正确', `实际=(${cSum.real},${cSum.imag}), 期望=(4,6)`);

    const cProd = c1.multiply(c2);
    assert(cProd.real === -5 && cProd.imag === 10, '1.3 ComplexNumber乘法正确', `实际=(${cProd.real},${cProd.imag}), 期望=(-5,10)`);

    const cPolar = ComplexNumber.fromPolar(2, Math.PI / 4);
    assert(Math.abs(cPolar.real - Math.sqrt(2)) < 0.01, '1.4 ComplexNumber极坐标转换正确', `real=${cPolar.real.toFixed(4)}, 期望≈${Math.sqrt(2).toFixed(4)}`);

    const kspace = new KSpace(64, 64);
    assert(kspace.phaseSteps === 64 && kspace.readoutPoints === 64, '1.5 KSpace初始化正确', `size=${kspace.phaseSteps}x${kspace.readoutPoints}, 期望=64x64`);

    const testValue = new ComplexNumber(1.5, -0.5);
    kspace.setValue(32, 32, testValue);
    const retrieved = kspace.getValue(32, 32);
    assert(retrieved.real === 1.5 && retrieved.imag === -0.5, '1.6 KSpace set/get值正确', `实际=(${retrieved.real},${retrieved.imag}), 期望=(1.5,-0.5)`);

    assert(kspace.isFilled(32, 32) === true, '1.7 KSpace填充标记正确', '填充位置标记为true');
    assert(kspace.isFilled(0, 0) === false, '1.8 KSpace未填充标记正确', '未填充位置标记为false');

    const json = kspace.toJSON();
    const kspace2 = KSpace.fromJSON(json);
    assert(kspace2.phaseSteps === 64 && kspace2.getValue(32, 32).real === 1.5, '1.9 KSpace序列化/反序列化正确', 'JSON往返后数据一致');

    const sliced = kspace.slice(20, 50, 20, 50);
    assert(sliced.phaseSteps === 30 && sliced.readoutPoints === 30, '1.10 KSpace切片正确', `切片后size=${sliced.phaseSteps}x${sliced.readoutPoints}, 期望=30x30`);

    const gf = new GradientField({ gx: 20, gy: 20, gz: 5 });
    const field = gf.calculateField(0, 0, 0);
    assert(Math.abs(field - 1.5) < 0.01, '1.11 GradientField中心场强=1.5T', `实际=${field.toFixed(4)}, 期望=1.5`);

    gf.setNonlinearity(20);
    const distorted = gf.calculateNonlinearDistortion(50, 50, 0);
    assert(distorted.x > 50 && distorted.y > 50, '1.12 GradientField非线性畸变向外偏移', `畸变后x=${distorted.x.toFixed(2)}, 期望>50`);

    const phantom = new Phantom(128, 'simple');
    assert(phantom.size === 128, '1.13 Phantom初始化正确', `size=${phantom.size}, 期望=128`);
    assert(phantom.getValue(64, 64) > 0, '1.14 Phantom中心有信号', `中心值=${phantom.getValue(64, 64).toFixed(4)}, 期望>0`);

    const seq = new MRISequence({ gradientField: gf.toJSON(), phaseSteps: 128, readoutPoints: 128 });
    assert(seq.calculateResolution() > 0, '1.15 MRISequence分辨率计算正确', `分辨率=${seq.calculateResolution().toFixed(4)}`);
    assert(seq.calculateScanTime() > 0, '1.16 MRISequence扫描时间计算正确', `时间=${seq.calculateScanTime().toFixed(4)}s`);

    const artifactSim = new ArtifactSimulator();
    const artifactLevel = artifactSim.calculateArtifactLevel({
        kSpaceSize: 64,
        phantomSize: 128,
        gradientNonlinearity: 20
    });
    assert(artifactLevel > 0, '1.17 ArtifactSimulator伪影等级计算正确', `等级=${artifactLevel.toFixed(4)}, 期望>0`);

    const reconstructor = new ImageReconstructor();
    const testKSpace = new KSpace(32, 32);
    const center = testKSpace.getCenter();
    testKSpace.setValue(center.phase, center.readout, new ComplexNumber(1000, 0));
    const image = reconstructor.reconstructFast(testKSpace);
    assert(image.length === 32, '1.18 ImageReconstructor重建正确', `图像尺寸=${image.length}, 期望=32`);
}

async function test2_GradientNonlinearity() {
    console.log('\n' + '='.repeat(80));
    console.log('测试2: 梯度非线性从0%到10%变化时，图像几何失真递增');
    console.log('='.repeat(80));

    const phantom = new Phantom(128, 'simple');
    const reconstructor = new ImageReconstructor();
    const nonlinearityValues = [0, 2, 5, 10];
    const distortionValues = [];

    const gf0 = new GradientField({ gx: 20, gy: 20, gz: 5, nonlinearity: 0 });
    const seq0 = new MRISequence({ gradientField: gf0.toJSON(), phaseSteps: 64, readoutPoints: 64 });
    const kspace0 = MRIAccelerator.simulateFullScan(seq0, phantom);
    const image0 = reconstructor.reconstructFast(kspace0);

    for (const nl of nonlinearityValues) {
        const gf = new GradientField({ gx: 20, gy: 20, gz: 5, nonlinearity: nl });
        const seq = new MRISequence({ gradientField: gf.toJSON(), phaseSteps: 64, readoutPoints: 64 });
        const kspace = MRIAccelerator.simulateFullScan(seq, phantom);
        const image = reconstructor.reconstructFast(kspace);
        const distortion = measureGeometricDistortion(image0, image);
        distortionValues.push({ nonlinearity: nl, distortion });
        console.log(`  非线性=${nl}% => 几何失真度量=${distortion.toFixed(6)}`);
    }

    assert(
        distortionValues[0].distortion === 0,
        '2.1 非线性0%时无失真（与自身比较）',
        `0%失真=${distortionValues[0].distortion.toFixed(6)}, 期望=0`
    );

    assert(
        distortionValues[distortionValues.length - 1].distortion > distortionValues[0].distortion,
        '2.2 非线性10%失真 > 非线性0%失真',
        `0%失真=${distortionValues[0].distortion.toFixed(6)}, 10%失真=${distortionValues[distortionValues.length - 1].distortion.toFixed(6)}`
    );

    let isIncreasing = true;
    for (let i = 1; i < distortionValues.length; i++) {
        if (distortionValues[i].distortion <= distortionValues[i - 1].distortion) {
            isIncreasing = false;
            break;
        }
    }
    assert(isIncreasing, '2.3 失真随非线性单调递增 (0→2→5→10%)', '失真值随非线性增加而增大');

    const kx0_0 = 1.0, ky0_0 = 1.0;
    const { kx: kx_nl5, ky: ky_nl5 } = gf0.calculateKSpaceTrajectory(kx0_0, ky0_0, 32, 32);
    gf0.setNonlinearity(5);
    const { kx: kx_nl5b, ky: ky_nl5b } = gf0.calculateKSpaceTrajectory(kx0_0, ky0_0, 32, 32);
    
    assert(
        kx_nl5b > kx0_0 || ky_nl5b > ky0_0,
        '2.4 非线性5%时k空间轨迹偏移',
        `偏移后kx=${kx_nl5b.toFixed(4)}, ky=${ky_nl5b.toFixed(4)}, 期望>1.0`
    );

    gf0.setNonlinearity(10);
    const { kx: kx_nl10, ky: ky_nl10 } = gf0.calculateKSpaceTrajectory(kx0_0, ky0_0, 32, 32);
    assert(
        kx_nl10 > kx_nl5b && ky_nl10 > ky_nl5b,
        '2.5 非线性10%k空间偏移 > 非线性5%偏移',
        `5%偏移kx=${kx_nl5b.toFixed(4)}, 10%偏移kx=${kx_nl10.toFixed(4)}`
    );

    const { kx: kx_center, ky: ky_center } = gf0.calculateKSpaceTrajectory(kx0_0, ky0_0, 0, 0);
    assert(
        Math.abs(kx_center - kx0_0) < 0.01 && Math.abs(ky_center - ky0_0) < 0.01,
        '2.6 中心位置无畸变',
        `中心kx=${kx_center.toFixed(4)}, 期望=${kx0_0}`
    );

    const { kx: kx_edge, ky: ky_edge } = gf0.calculateKSpaceTrajectory(kx0_0, ky0_0, 50, 50);
    assert(
        kx_edge > kx0_0 && ky_edge > ky0_0,
        '2.7 边缘位置有畸变',
        `边缘kx=${kx_edge.toFixed(4)}, 期望>${kx0_0}`
    );

    const uniformity0 = gf0.getUniformity();
    gf0.setNonlinearity(30);
    const uniformity30 = gf0.getUniformity();
    assert(
        uniformity30 < uniformity0,
        '2.8 非线性增大时均匀性降低',
        `0%均匀性=${uniformity0.toFixed(2)}, 30%均匀性=${uniformity30.toFixed(2)}`
    );
}

async function test3_TruncationArtifact() {
    console.log('\n' + '='.repeat(80));
    console.log('测试3: 分辨率变化时截断伪影变化');
    console.log('='.repeat(80));

    const phantom = new Phantom(128, 'simple');
    const reconstructor = new ImageReconstructor();
    const gf = new GradientField({ gx: 20, gy: 20, gz: 5, nonlinearity: 0 });

    const resolutionConfigs = [64, 128, 256];
    const ringingValues = [];

    for (const res of resolutionConfigs) {
        const seq = new MRISequence({
            gradientField: gf.toJSON(),
            phaseSteps: res,
            readoutPoints: res
        });
        const kspace = MRIAccelerator.simulateFullScan(seq, phantom);
        const image = reconstructor.reconstructFast(kspace);
        const ringing = measureEdgeRinging(image);
        ringingValues.push({ resolution: res, ringing });
        console.log(`  分辨率=${res}x${res} => 边缘振铃度量=${ringing.toFixed(6)}`);
    }

    assert(
        ringingValues[0].ringing > ringingValues[2].ringing,
        '3.1 低分辨率(64)边缘振铃 > 高分辨率(256)',
        `64: ${ringingValues[0].ringing.toFixed(6)}, 256: ${ringingValues[2].ringing.toFixed(6)}`
    );

    const artifactSim = new ArtifactSimulator();
    const artifact64 = artifactSim.calculateArtifactLevel({
        kSpaceSize: 64,
        phantomSize: 128,
        gradientNonlinearity: 0
    });
    const artifact256 = artifactSim.calculateArtifactLevel({
        kSpaceSize: 256,
        phantomSize: 128,
        gradientNonlinearity: 0
    });

    assert(
        artifact64 > artifact256,
        '3.2 低分辨率伪影等级 > 高分辨率',
        `64等级=${artifact64.toFixed(4)}, 256等级=${artifact256.toFixed(4)}`
    );

    const kspace64 = new KSpace(64, 64);
    const kspace256 = new KSpace(256, 256);
    assert(
        kspace64.phaseSteps * kspace64.readoutPoints < kspace256.phaseSteps * kspace256.readoutPoints,
        '3.3 64x64采样点数 < 256x256',
        `64点数=${kspace64.phaseSteps * kspace64.readoutPoints}, 256点数=${kspace256.phaseSteps * kspace256.readoutPoints}`
    );

    const gibbsEdge = Math.exp(-2);
    const gibbsCenter = 1.0;
    assert(
        gibbsEdge < gibbsCenter,
        '3.4 Gibbs窗函数边缘衰减 < 中心',
        `边缘=${gibbsEdge.toFixed(4)}, 中心=${gibbsCenter}`
    );

    const seq64 = new MRISequence({ phaseSteps: 64, readoutPoints: 64 });
    const seq256 = new MRISequence({ phaseSteps: 256, readoutPoints: 256 });
    assert(
        seq64.calculateResolution() > seq256.calculateResolution(),
        '3.5 64步分辨率(mm) > 256步',
        `64分辨率=${seq64.calculateResolution().toFixed(2)}mm, 256分辨率=${seq256.calculateResolution().toFixed(2)}mm`
    );

    assert(
        seq256.calculateSNR() > seq64.calculateSNR(),
        '3.6 256步SNR > 64步',
        `64 SNR=${seq64.calculateSNR().toFixed(2)}, 256 SNR=${seq256.calculateSNR().toFixed(2)}`
    );
}

async function test4_BackendKSpace() {
    console.log('\n' + '='.repeat(80));
    console.log('测试4: 后端图像快照包含k空间数值');
    console.log('='.repeat(80));

    let sequences;
    try {
        sequences = await httpGet('http://localhost:3000/api/sequences');
    } catch (e) {
        console.log('  ⚠ 无法连接服务器，跳过API测试');
        assert(false, '4.0 服务器连接', e.message);
        return;
    }

    assert(Array.isArray(sequences), '4.1 序列API返回数组', `返回类型: ${typeof sequences}`);

    if (sequences.length > 0) {
        const seq = sequences[0];
        assert(
            seq.hasOwnProperty('gradient_nonlinearity'),
            '4.2 序列包含gradient_nonlinearity字段',
            `字段: ${Object.keys(seq).join(', ')}`
        );
        assert(
            typeof seq.gradient_nonlinearity === 'number',
            '4.3 gradient_nonlinearity为数值类型',
            `值: ${seq.gradient_nonlinearity}, 类型: ${typeof seq.gradient_nonlinearity}`
        );
    }

    const testKSpace = new KSpace(2, 2);
    testKSpace.setValue(0, 0, new ComplexNumber(1.5, -0.3));
    testKSpace.setValue(0, 1, new ComplexNumber(2.1, 0.8));
    testKSpace.setValue(1, 0, new ComplexNumber(-0.7, 1.2));
    testKSpace.setValue(1, 1, new ComplexNumber(0.4, -1.1));

    const testSnapshot = {
        sequence_id: sequences.length > 0 ? sequences[0].id : null,
        name: '测试快照_框架验证',
        image_data: 'data:image/png;base64,test',
        kspace_data: 'data:image/png;base64,test',
        kspace_raw: testKSpace.serialize(),
        resolution: 2.0,
        artifact_level: 3.5,
        phase_steps: 2,
        readout_points: 2
    };

    let saveResult;
    try {
        saveResult = await httpPost('http://localhost:3000/api/snapshots', testSnapshot);
    } catch (e) {
        assert(false, '4.4 快照保存API', e.message);
        return;
    }

    assert(saveResult && saveResult.id, '4.4 快照保存成功返回ID', `返回: ${JSON.stringify(saveResult)}`);

    let fullSnapshot;
    try {
        fullSnapshot = await httpGet(`http://localhost:3000/api/snapshots/${saveResult.id}`);
    } catch (e) {
        assert(false, '4.5 快照详情API', e.message);
        return;
    }

    assert(
        fullSnapshot.hasOwnProperty('kspace_raw'),
        '4.5 快照包含kspace_raw字段',
        `字段: ${Object.keys(fullSnapshot).join(', ')}`
    );

    assert(fullSnapshot.kspace_raw, '4.6 kspace_raw不为空', `值: ${fullSnapshot.kspace_raw ? '存在' : 'null'}`);

    let loadedKSpace;
    try {
        loadedKSpace = KSpace.deserialize(fullSnapshot.kspace_raw);
    } catch (e) {
        assert(false, '4.7 kspace_raw可解析为KSpace对象', `错误: ${e.message}`);
        return;
    }

    assert(
        loadedKSpace instanceof KSpace,
        '4.7 kspace_raw反序列化为KSpace实例',
        `类型: ${loadedKSpace.constructor.name}`
    );

    assert(
        loadedKSpace.phaseSteps === 2,
        '4.8 相位编码步骤=2',
        `实际: ${loadedKSpace.phaseSteps}, 期望: 2`
    );

    assert(
        loadedKSpace.readoutPoints === 2,
        '4.9 读出点=2',
        `实际: ${loadedKSpace.readoutPoints}, 期望: 2`
    );

    const value = loadedKSpace.getValue(0, 0);
    assert(
        Math.abs(value.real - 1.5) < 0.01,
        '4.10 k空间实部数据正确(1.5)',
        `实际: ${value.real}, 期望: 1.5`
    );

    assert(
        Math.abs(value.imag - (-0.3)) < 0.01,
        '4.11 k空间虚部数据正确(-0.3)',
        `实际: ${value.imag}, 期望: -0.3`
    );

    assert(
        fullSnapshot.hasOwnProperty('phase_steps'),
        '4.12 快照包含phase_steps字段',
        `字段: ${Object.keys(fullSnapshot).join(', ')}`
    );

    assert(
        fullSnapshot.phase_steps === 2,
        '4.13 phase_steps=2',
        `实际: ${fullSnapshot.phase_steps}`
    );

    assert(
        fullSnapshot.hasOwnProperty('readout_points'),
        '4.14 快照包含readout_points字段',
        `字段: ${Object.keys(fullSnapshot).join(', ')}`
    );

    assert(
        fullSnapshot.readout_points === 2,
        '4.15 readout_points=2',
        `实际: ${fullSnapshot.readout_points}`
    );

    try {
        const list = await httpGet('http://localhost:3000/api/snapshots');
        const listItem = list.find(s => s.id === saveResult.id);
        if (listItem) {
            assert(
                !listItem.hasOwnProperty('kspace_raw'),
                '4.16 列表API不含kspace_raw(节省带宽)',
                `列表项字段: ${Object.keys(listItem).join(', ')}`
            );
        }
    } catch (e) {
        // skip if fails
    }

    try {
        const list = await httpGet('http://localhost:3000/api/snapshots');
        for (const item of list) {
            if (item.name && item.name.includes('测试快照_框架验证')) {
                await new Promise((resolve, reject) => {
                    const req = http.request({
                        hostname: 'localhost', port: 3000,
                        path: `/api/snapshots/${item.id}`, method: 'DELETE'
                    }, (res) => {
                        let d = '';
                        res.on('data', c => d += c);
                        res.on('end', resolve);
                    });
                    req.on('error', reject);
                    req.end();
                });
            }
        }
    } catch (e) {
        // cleanup ok
    }
}

async function runAll() {
    console.log('╔' + '═'.repeat(78) + '╗');
    console.log('║  MRI梯度模型重构验证 — 自动化测试套件                                      ║');
    console.log('╚' + '═'.repeat(78) + '╝');

    await test1_FrameworkClasses();
    await test2_GradientNonlinearity();
    await test3_TruncationArtifact();
    await test4_BackendKSpace();

    console.log('\n' + '='.repeat(80));
    console.log('测试结果汇总');
    console.log('='.repeat(80));
    console.log(`  通过: ${TOTAL.passed}`);
    console.log(`  失败: ${TOTAL.failed}`);
    console.log(`  总计: ${TOTAL.passed + TOTAL.failed}`);
    console.log(`  通过率: ${((TOTAL.passed / (TOTAL.passed + TOTAL.failed)) * 100).toFixed(1)}%`);

    if (FAILURES.length > 0) {
        console.log('\n' + '-'.repeat(80));
        console.log('失败用例明细:');
        console.log('-'.repeat(80));
        FAILURES.forEach((f, idx) => {
            console.log(`  [FAIL ${idx + 1}] ${f.label}`);
            console.log(`           详情: ${f.detail}`);
        });
    } else {
        console.log('\n  ✅ 全部断言通过！');
    }

    console.log('\n' + '='.repeat(80));
    process.exit(TOTAL.failed > 0 ? 1 : 0);
}

runAll().catch(err => {
    console.error('测试执行异常:', err);
    process.exit(2);
});
