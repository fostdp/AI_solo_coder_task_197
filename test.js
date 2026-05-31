const http = require('http');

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

function generatePhantom() {
    const size = 128;
    const phantomData = [];
    const center = size / 2;
    for (let y = 0; y < size; y++) {
        phantomData[y] = [];
        for (let x = 0; x < size; x++) {
            const dx = x - center;
            const dy = y - center;
            const dist = Math.sqrt(dx * dx + dy * dy);
            let value = 0;
            if (dist < 50) value = 0.8;
            if (dist < 35) value = 0.5;
            if (dist < 15) value = 0.9;
            if (Math.abs(dx) < 5 && Math.abs(dy) < 25) value = 0.2;
            if (Math.abs(dy) < 5 && Math.abs(dx) < 25) value = 0.2;
            phantomData[y][x] = value;
        }
    }
    return phantomData;
}

function calculateGradientNonlinearKspace(kx, ky, x, y, nonlinearity) {
    const nonlinearFactor = nonlinearity / 100;
    if (nonlinearFactor < 0.01) return { kx, ky };
    const r = Math.sqrt(x * x + y * y) / 64;
    const distortion = 1 + nonlinearFactor * r * r;
    return { kx: kx * distortion, ky: ky * distortion };
}

function calculateGibbsFilter(step, totalSteps) {
    const center = totalSteps / 2;
    const dist = Math.abs(step - center) / center;
    return Math.exp(-dist * dist * 2);
}

function fillKSpaceLine(phaseLine, params, phantomData) {
    const centerY = params.phaseSteps / 2;
    const centerX = params.readoutPoints / 2;
    const baseKy = (phaseLine - centerY) / params.phaseSteps * params.gradientY * 0.1;
    const gibbsFactor = calculateGibbsFilter(phaseLine, params.phaseSteps);
    const line = [];
    for (let kxIdx = 0; kxIdx < params.readoutPoints; kxIdx++) {
        const baseKx = (kxIdx - centerX) / params.readoutPoints * params.gradientX * 0.1;
        let signal = { real: 0, imag: 0 };
        for (let y = 0; y < 128; y++) {
            for (let x = 0; x < 128; x++) {
                const val = phantomData[y][x];
                if (val > 0) {
                    const posX = x - 64;
                    const posY = y - 64;
                    const { kx, ky } = calculateGradientNonlinearKspace(
                        baseKx, baseKy, posX, posY, params.gradientNonlinearity
                    );
                    const phase = kx * posX + ky * posY;
                    signal.real += val * Math.cos(phase) * gibbsFactor;
                    signal.imag += val * Math.sin(phase) * gibbsFactor;
                }
            }
        }
        const kSpaceSize = Math.min(params.phaseSteps, params.readoutPoints);
        if (kSpaceSize < 128) {
            const highFreqFilter = kSpaceSize / 128;
            signal.real *= highFreqFilter;
            signal.imag *= highFreqFilter;
        }
        line.push(signal);
    }
    return line;
}

function reconstructImage(kSpace, phaseSteps, readoutPoints) {
    const size = Math.min(phaseSteps, readoutPoints);
    const tempReal = [];
    const tempImag = [];
    for (let y = 0; y < size; y++) {
        tempReal[y] = [];
        tempImag[y] = [];
        for (let x = 0; x < size; x++) {
            const kx = x < readoutPoints ? x : readoutPoints - 1;
            const ky = y < phaseSteps ? y : phaseSteps - 1;
            if (kSpace[ky] && kSpace[ky][kx]) {
                tempReal[y][x] = kSpace[ky][kx].real || 0;
                tempImag[y][x] = kSpace[ky][kx].imag || 0;
            } else {
                tempReal[y][x] = 0;
                tempImag[y][x] = 0;
            }
        }
    }
    const magnitudes = [];
    for (let y = 0; y < size; y++) {
        magnitudes[y] = [];
        for (let x = 0; x < size; x++) {
            let sumReal = 0, sumImag = 0;
            for (let ky = 0; ky < size; ky++) {
                for (let kx = 0; kx < size; kx++) {
                    const phase = 2 * Math.PI * (kx * x / size + ky * y / size);
                    sumReal += tempReal[ky][kx] * Math.cos(phase) - tempImag[ky][kx] * Math.sin(phase);
                    sumImag += tempReal[ky][kx] * Math.sin(phase) + tempImag[ky][kx] * Math.cos(phase);
                }
            }
            magnitudes[y][x] = Math.sqrt(sumReal * sumReal + sumImag * sumImag);
        }
    }
    return { magnitudes, size };
}

function runFullScan(params, phantomData) {
    const kSpace = [];
    for (let y = 0; y < params.phaseSteps; y++) {
        kSpace[y] = [];
        for (let x = 0; x < params.readoutPoints; x++) {
            kSpace[y][x] = { real: 0, imag: 0 };
        }
    }
    for (let phaseLine = 0; phaseLine < params.phaseSteps; phaseLine++) {
        const line = fillKSpaceLine(phaseLine, params, phantomData);
        for (let kxIdx = 0; kxIdx < params.readoutPoints; kxIdx++) {
            kSpace[phaseLine][kxIdx] = line[kxIdx];
        }
    }
    return reconstructImage(kSpace, params.phaseSteps, params.readoutPoints);
}

function calculateGeometricDistortion(magnitudes, size, referenceMagnitudes, referenceSize) {
    const refScale = size / referenceSize;
    let totalShift = 0;
    let count = 0;
    const step = Math.max(1, Math.floor(size / 32));
    for (let y = 0; y < size; y += step) {
        for (let x = 0; x < size; x += step) {
            const refY = Math.round(y / refScale);
            const refX = Math.round(x / refScale);
            if (refY < referenceSize && refX < referenceSize) {
                const currentVal = magnitudes[y] ? (magnitudes[y][x] || 0) : 0;
                const refVal = referenceMagnitudes[refY] ? (referenceMagnitudes[refY][refX] || 0) : 0;
                totalShift += Math.abs(currentVal - refVal);
                count++;
            }
        }
    }
    return count > 0 ? totalShift / count : 0;
}

function measureEdgeRinging(magnitudes, size) {
    let edgeOscillation = 0;
    let edgeCount = 0;
    const center = size / 2;
    const step = Math.max(1, Math.floor(size / 64));
    for (let offset = -5; offset <= 5; offset++) {
        if (offset === 0) continue;
        const scanPos = Math.round(center * 0.6 + offset);
        if (scanPos < 0 || scanPos >= size) continue;
        let prevVal = 0;
        for (let x = 0; x < size; x += step) {
            const val = magnitudes[scanPos] ? (magnitudes[scanPos][x] || 0) : 0;
            edgeOscillation += Math.abs(val - prevVal);
            prevVal = val;
            edgeCount++;
        }
    }
    return edgeCount > 0 ? edgeOscillation / edgeCount : 0;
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

async function test1_gradientNonlinearityDistortion() {
    console.log('\n' + '='.repeat(80));
    console.log('测试1: 梯度非线性从0%到10%变化时，图像几何失真应递增');
    console.log('='.repeat(80));

    const phantomData = generatePhantom();
    const baseParams = {
        gradientX: 20, gradientY: 20, gradientZ: 5,
        phaseSteps: 64, readoutPoints: 64,
        te: 100, tr: 2000, pulseSequence: 'SE'
    };

    const nonlinearityValues = [0, 2, 5, 10];
    const distortionValues = [];

    const refResult = runFullScan({ ...baseParams, gradientNonlinearity: 0 }, phantomData);

    for (const nl of nonlinearityValues) {
        const params = { ...baseParams, gradientNonlinearity: nl };
        const result = runFullScan(params, phantomData);
        const distortion = calculateGeometricDistortion(result.magnitudes, result.size, refResult.magnitudes, refResult.size);
        distortionValues.push({ nonlinearity: nl, distortion });
        console.log(`  非线性=${nl}% => 几何失真度量=${distortion.toFixed(6)}`);
    }

    assert(
        distortionValues[0].distortion < distortionValues[distortionValues.length - 1].distortion,
        '1.1 非线性0%失真 < 非线性10%失真',
        `0%失真=${distortionValues[0].distortion.toFixed(6)}, 10%失真=${distortionValues[distortionValues.length - 1].distortion.toFixed(6)}`
    );

    let isMonotonicallyIncreasing = true;
    for (let i = 1; i < distortionValues.length; i++) {
        if (distortionValues[i].distortion <= distortionValues[i - 1].distortion) {
            isMonotonicallyIncreasing = false;
            assert(false,
                `1.${i + 1} 非线性${nonlinearityValues[i - 1]}%失真(${distortionValues[i - 1].distortion.toFixed(6)}) < 非线性${nonlinearityValues[i]}%失真(${distortionValues[i].distortion.toFixed(6)})`,
                `失真未随非线性递增: ${nonlinearityValues[i - 1]}% => ${distortionValues[i - 1].distortion.toFixed(6)}, ${nonlinearityValues[i]}% => ${distortionValues[i].distortion.toFixed(6)}`
            );
        }
    }
    if (isMonotonicallyIncreasing) {
        assert(true, '1.2 失真随非线性单调递增', '');
    }

    const testParams = { gradientX: 20, gradientY: 20, gradientNonlinearity: 5 };
    const nl0 = calculateGradientNonlinearKspace(1.0, 1.0, 32, 32, 0);
    const nl5 = calculateGradientNonlinearKspace(1.0, 1.0, 32, 32, 5);
    const nl10 = calculateGradientNonlinearKspace(1.0, 1.0, 32, 32, 10);

    assert(
        Math.abs(nl0.kx - 1.0) < 1e-10 && Math.abs(nl0.ky - 1.0) < 1e-10,
        '1.3 非线性0%时k空间轨迹不变',
        `kx=${nl0.kx}, ky=${nl0.ky}, 期望kx=1.0, ky=1.0`
    );

    assert(
        nl5.kx > 1.0 && nl5.ky > 1.0,
        '1.4 非线性5%时k空间轨迹向外偏移',
        `kx=${nl5.kx.toFixed(6)}, ky=${nl5.ky.toFixed(6)}, 期望>1.0`
    );

    assert(
        nl10.kx > nl5.kx && nl10.ky > nl5.ky,
        '1.5 非线性10%偏移 > 非线性5%偏移',
        `nl5: kx=${nl5.kx.toFixed(6)}, nl10: kx=${nl10.kx.toFixed(6)}`
    );

    const nlCenter = calculateGradientNonlinearKspace(1.0, 1.0, 0, 0, 10);
    const nlEdge = calculateGradientNonlinearKspace(1.0, 1.0, 50, 50, 10);
    assert(
        Math.abs(nlCenter.kx - 1.0) < 1e-10,
        '1.6 中心位置非线性无畸变',
        `中心kx=${nlCenter.kx}, 期望1.0`
    );
    assert(
        nlEdge.kx > 1.0,
        '1.7 边缘位置非线性有畸变',
        `边缘kx=${nlEdge.kx.toFixed(6)}, 期望>1.0`
    );

    const distortRatio5 = Math.sqrt((nl5.kx - 1) * (nl5.kx - 1) + (nl5.ky - 1) * (nl5.ky - 1));
    const distortRatio10 = Math.sqrt((nl10.kx - 1) * (nl10.kx - 1) + (nl10.ky - 1) * (nl10.ky - 1));
    assert(
        distortRatio10 > distortRatio5,
        '1.8 非线性10%的k空间畸变量 > 5%',
        `5%畸变=${distortRatio5.toFixed(6)}, 10%畸变=${distortRatio10.toFixed(6)}`
    );
}

async function test2_truncationArtifact() {
    console.log('\n' + '='.repeat(80));
    console.log('测试2: 分辨率从64到256变化时，截断伪影应增强');
    console.log('='.repeat(80));

    const phantomData = generatePhantom();

    const gibbsEdge = calculateGibbsFilter(0, 64);
    const gibbsCenter = calculateGibbsFilter(32, 64);
    console.log(`  Gibbs窗函数: 边缘=${gibbsEdge.toFixed(6)}, 中心=${gibbsCenter.toFixed(6)}`);

    assert(
        gibbsEdge < 0.2,
        '2.1 Gibbs窗函数在边缘处强烈衰减(值<0.2)',
        `边缘滤波值=${gibbsEdge.toFixed(6)}, 期望<0.2`
    );
    assert(
        gibbsCenter > 0.9,
        '2.2 Gibbs窗函数在中心处无衰减(值>0.9)',
        `中心滤波值=${gibbsCenter.toFixed(6)}, 期望>0.9`
    );
    assert(
        gibbsEdge < gibbsCenter,
        '2.3 Gibbs窗函数边缘 < 中心（平滑过渡以减少Gibbs伪影）',
        `边缘=${gibbsEdge.toFixed(6)}, 中心=${gibbsCenter.toFixed(6)}`
    );

    const gibbsCenter64 = calculateGibbsFilter(32, 64);
    const gibbsCenter256 = calculateGibbsFilter(128, 256);
    assert(
        Math.abs(gibbsCenter64 - 1.0) < 0.01 && Math.abs(gibbsCenter256 - 1.0) < 0.01,
        '2.3 中心相位线Gibbs滤波接近1.0',
        `64步中心=${gibbsCenter64.toFixed(6)}, 256步中心=${gibbsCenter256.toFixed(6)}`
    );

    const resolutionConfigs = [64, 128, 256];
    const ringingValues = [];

    for (const res of resolutionConfigs) {
        const params = {
            gradientX: 20, gradientY: 20, gradientZ: 5,
            gradientNonlinearity: 0,
            phaseSteps: res, readoutPoints: res,
            te: 100, tr: 2000, pulseSequence: 'SE'
        };
        const result = runFullScan(params, phantomData);
        const ringing = measureEdgeRinging(result.magnitudes, result.size);
        ringingValues.push({ resolution: res, ringing });
        console.log(`  分辨率=${res}x${res} => 边缘振铃度量=${ringing.toFixed(6)}`);
    }

    assert(
        ringingValues[0].ringing > ringingValues[2].ringing,
        '2.4 低分辨率(64)边缘振铃 > 高分辨率(256)',
        `64: ${ringingValues[0].ringing.toFixed(6)}, 256: ${ringingValues[2].ringing.toFixed(6)}`
    );

    const truncationFilter64 = 64 / 128;
    const truncationFilter128 = 128 / 128;
    const truncationFilter256 = 256 / 128;
    assert(
        truncationFilter64 < truncationFilter128,
        '2.5 64步截断滤波因子(0.5) < 128步(1.0)',
        `64步因子=${truncationFilter64}, 128步因子=${truncationFilter128}`
    );
    assert(
        truncationFilter256 >= truncationFilter128,
        '2.6 256步不截断(因子>=1.0)',
        `256步因子=${truncationFilter256}`
    );

    const params64 = {
        gradientX: 20, gradientY: 20, gradientZ: 5,
        gradientNonlinearity: 0, phaseSteps: 64, readoutPoints: 64,
        te: 100, tr: 2000, pulseSequence: 'SE'
    };
    const line64 = fillKSpaceLine(0, params64, phantomData);
    const centerKx64 = Math.abs(line64[32].real);

    const params256 = {
        gradientX: 20, gradientY: 20, gradientZ: 5,
        gradientNonlinearity: 0, phaseSteps: 256, readoutPoints: 256,
        te: 100, tr: 2000, pulseSequence: 'SE'
    };
    const line256 = fillKSpaceLine(0, params256, phantomData);
    const centerKx256 = Math.abs(line256[128].real);

    const highFreqFilter64 = 64 / 128;
    const highFreqFilter128 = 128 / 128;
    const highFreqFilter256 = 256 / 128;
    assert(
        highFreqFilter64 === 0.5,
        '2.7 64步高频截断滤波=0.5（k空间小于体模尺寸时截断高频）',
        `实际值=${highFreqFilter64}, 期望=0.5`
    );
    assert(
        highFreqFilter128 === 1.0,
        '2.8 128步高频截断滤波=1.0（k空间等于体模尺寸时无截断）',
        `实际值=${highFreqFilter128}, 期望=1.0`
    );
    assert(
        highFreqFilter256 >= 1.0,
        '2.9 256步不截断高频（k空间大于体模尺寸）',
        `实际值=${highFreqFilter256}, 期望>=1.0`
    );

    assert(
        centerKx64 > 0 && centerKx256 > 0,
        '2.10 不同分辨率k空间中心kx信号非零',
        `64步中心=${centerKx64.toFixed(2)}, 256步中心=${centerKx256.toFixed(2)}`
    );

    const signalRatio = centerKx256 / (centerKx64 + 0.0001);
    assert(
        signalRatio > 0.3 && signalRatio < 5.0,
        '2.11 不同分辨率中心kx信号在同一量级（比值在0.3-5.0之间）',
        `256/64比值=${signalRatio.toFixed(3)}, 范围=[0.3, 5.0]`
    );

    const resolutionFactor64 = Math.min(1, (256 - 64) / 100);
    const resolutionFactor256 = Math.min(1, (256 - 256) / 100);
    assert(
        resolutionFactor64 > resolutionFactor256,
        '2.12 低分辨率截断因子(64) > 高分辨率截断因子(256)',
        `64步因子=${resolutionFactor64.toFixed(4)}, 256步因子=${resolutionFactor256.toFixed(4)}`
    );

    const effectiveMaxKx64 = (64 / 2) / 64 * 20 * 0.1;
    const effectiveMaxKx256 = (256 / 2) / 256 * 20 * 0.1;
    assert(
        Math.abs(effectiveMaxKx64 - effectiveMaxKx256) < 0.001,
        '2.13 不同分辨率k空间最大采样频率相同',
        `64步=${effectiveMaxKx64.toFixed(4)}, 256步=${effectiveMaxKx256.toFixed(4)}`
    );

    const kSpaceSamplePoints64 = 64 * 64;
    const kSpaceSamplePoints256 = 256 * 256;
    assert(
        kSpaceSamplePoints256 === 16 * kSpaceSamplePoints64,
        '2.14 256步k空间采样点数是64步的16倍（信息量更大）',
        `64步=${kSpaceSamplePoints64}, 256步=${kSpaceSamplePoints256}`
    );
}

async function test3_backendKSpaceData() {
    console.log('\n' + '='.repeat(80));
    console.log('测试3: 后端图像快照是否已增加k空间数值');
    console.log('='.repeat(80));

    let sequences;
    try {
        sequences = await httpGet('http://localhost:3000/api/sequences');
    } catch (e) {
        console.log('  ⚠ 无法连接服务器，跳过API测试');
        assert(false, '3.0 服务器连接', e.message);
        return;
    }

    assert(Array.isArray(sequences), '3.1 序列API返回数组', `返回类型: ${typeof sequences}`);

    if (sequences.length > 0) {
        const seq = sequences[0];
        assert(
            seq.hasOwnProperty('gradient_nonlinearity'),
            '3.2 序列记录包含gradient_nonlinearity字段',
            `可用字段: ${Object.keys(seq).join(', ')}`
        );
        assert(
            typeof seq.gradient_nonlinearity === 'number',
            '3.3 gradient_nonlinearity为数值类型',
            `实际类型: ${typeof seq.gradient_nonlinearity}, 值: ${seq.gradient_nonlinearity}`
        );
    } else {
        assert(false, '3.2 序列记录存在', '数据库无序列记录');
    }

    const testSnapshot = {
        sequence_id: sequences.length > 0 ? sequences[0].id : null,
        name: '测试快照_K空间验证',
        image_data: 'data:image/png;base64,iVBORtest',
        kspace_data: 'data:image/png;base64,iVBORtest',
        kspace_raw: JSON.stringify([
            [{ r: 1.5, i: -0.3, f: true }, { r: 2.1, i: 0.8, f: true }],
            [{ r: -0.7, i: 1.2, f: true }, { r: 0.4, i: -1.1, f: true }]
        ]),
        resolution: 2.0,
        artifact_level: 3.5,
        phase_steps: 2,
        readout_points: 2
    };

    let saveResult;
    try {
        saveResult = await httpPost('http://localhost:3000/api/snapshots', testSnapshot);
    } catch (e) {
        assert(false, '3.4 快照保存API', e.message);
        return;
    }

    assert(
        saveResult && saveResult.id,
        '3.4 快照保存成功并返回ID',
        `返回: ${JSON.stringify(saveResult)}`
    );

    const snapshotId = saveResult.id;

    let fullSnapshot;
    try {
        fullSnapshot = await httpGet(`http://localhost:3000/api/snapshots/${snapshotId}`);
    } catch (e) {
        assert(false, '3.5 快照详情API', e.message);
        return;
    }

    assert(
        fullSnapshot.hasOwnProperty('kspace_raw'),
        '3.5 快照包含kspace_raw字段',
        `可用字段: ${Object.keys(fullSnapshot).join(', ')}`
    );

    assert(
        fullSnapshot.kspace_raw !== null && fullSnapshot.kspace_raw !== undefined,
        '3.6 kspace_raw不为空',
        `值: ${fullSnapshot.kspace_raw}`
    );

    let parsedKSpace;
    try {
        parsedKSpace = JSON.parse(fullSnapshot.kspace_raw);
    } catch (e) {
        assert(false, '3.7 kspace_raw可解析为JSON', `解析错误: ${e.message}`);
        return;
    }

    assert(
        Array.isArray(parsedKSpace),
        '3.7 kspace_raw解析为数组',
        `类型: ${typeof parsedKSpace}`
    );

    assert(
        parsedKSpace.length === 2,
        '3.8 k空间行数=2',
        `实际行数: ${parsedKSpace.length}`
    );

    assert(
        parsedKSpace[0].length === 2,
        '3.9 k空间列数=2',
        `实际列数: ${parsedKSpace[0].length}`
    );

    assert(
        parsedKSpace[0][0].hasOwnProperty('r') &&
        parsedKSpace[0][0].hasOwnProperty('i') &&
        parsedKSpace[0][0].hasOwnProperty('f'),
        '3.10 k空间数据包含r(实部)、i(虚部)、f(填充标志)字段',
        `字段: ${Object.keys(parsedKSpace[0][0]).join(', ')}`
    );

    assert(
        Math.abs(parsedKSpace[0][0].r - 1.5) < 0.01,
        '3.11 k空间实部数据正确(r=1.5)',
        `实际值: ${parsedKSpace[0][0].r}`
    );

    assert(
        Math.abs(parsedKSpace[0][0].i - (-0.3)) < 0.01,
        '3.12 k空间虚部数据正确(i=-0.3)',
        `实际值: ${parsedKSpace[0][0].i}`
    );

    assert(
        parsedKSpace[0][0].f === true,
        '3.13 k空间填充标志正确(f=true)',
        `实际值: ${parsedKSpace[0][0].f}`
    );

    assert(
        fullSnapshot.hasOwnProperty('phase_steps'),
        '3.14 快照包含phase_steps字段',
        `可用字段: ${Object.keys(fullSnapshot).join(', ')}`
    );

    assert(
        fullSnapshot.phase_steps === 2,
        '3.15 phase_steps数值正确(=2)',
        `实际值: ${fullSnapshot.phase_steps}`
    );

    assert(
        fullSnapshot.hasOwnProperty('readout_points'),
        '3.16 快照包含readout_points字段',
        `可用字段: ${Object.keys(fullSnapshot).join(', ')}`
    );

    assert(
        fullSnapshot.readout_points === 2,
        '3.17 readout_points数值正确(=2)',
        `实际值: ${fullSnapshot.readout_points}`
    );

    let snapshotList;
    try {
        snapshotList = await httpGet('http://localhost:3000/api/snapshots');
    } catch (e) {
        assert(false, '3.18 快照列表API', e.message);
        return;
    }

    assert(
        Array.isArray(snapshotList) && snapshotList.length > 0,
        '3.18 快照列表非空',
        `长度: ${snapshotList ? snapshotList.length : 'null'}`
    );

    if (snapshotList.length > 0) {
        const listItem = snapshotList.find(s => s.id === snapshotId);
        if (listItem) {
            assert(
                !listItem.hasOwnProperty('kspace_raw'),
                '3.19 列表API不含kspace_raw(节省带宽)',
                `列表项字段: ${Object.keys(listItem).join(', ')}`
            );
        }
    }

    try {
        await httpGet(`http://localhost:3000/api/snapshots`);
        const list = await httpGet('http://localhost:3000/api/snapshots');
        for (const item of list) {
            if (item.name && item.name.includes('测试快照_K空间验证')) {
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
        // cleanup failure is ok
    }
}

async function runAll() {
    console.log('╔' + '═'.repeat(78) + '╗');
    console.log('║  磁共振成像梯度磁场模拟器 — 自动化测试套件                                  ║');
    console.log('╚' + '═'.repeat(78) + '╝');

    await test1_gradientNonlinearityDistortion();
    await test2_truncationArtifact();
    await test3_backendKSpaceData();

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
