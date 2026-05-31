class MRISequenceEditor {
    constructor(simulator) {
        this.simulator = simulator;
        this.canvas = null;
        this.ctx = null;
        this.duration = 200;
        this.grid = 10;
        this.selectedTool = null;
        this.selectedEvent = null;
        this.events = [];
        this.isDragging = false;
        this.dragStartX = 0;
        this.init();
    }

    init() {
        this.initDefaultEvents();
    }

    initDefaultEvents() {
        this.events = [
            { type: 'rf-90', name: '90° RF', start: 10, duration: 15, amplitude: 1.0, color: '#f472b6' },
            { type: 'gz-slice', name: 'Gz选层', start: 10, duration: 20, amplitude: 0.8, color: '#10b981' },
            { type: 'gx-rewind', name: 'Gx回绕', start: 35, duration: 10, amplitude: -0.5, color: '#00d4ff' },
            { type: 'gy-phase', name: 'Gy相位', start: 35, duration: 15, amplitude: 0.6, color: '#7c3aed' },
            { type: 'gx-encode', name: 'Gx编码', start: 55, duration: 40, amplitude: 1.0, color: '#00d4ff' },
            { type: 'adc', name: 'ADC采样', start: 60, duration: 30, amplitude: 0.7, color: '#fbbf24' }
        ];
    }

    open() {
        document.getElementById('sequenceEditorModal').classList.add('show');
        this.canvas = document.getElementById('timelineCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.bindEvents();
        this.drawTimeline();
    }

    close() {
        document.getElementById('sequenceEditorModal').classList.remove('show');
    }

    bindEvents() {
        this.canvas.addEventListener('mousedown', (e) => this.handleMouseDown(e));
        this.canvas.addEventListener('mousemove', (e) => this.handleMouseMove(e));
        this.canvas.addEventListener('mouseup', (e) => this.handleMouseUp(e));
        this.canvas.addEventListener('click', (e) => this.handleClick(e));

        document.querySelectorAll('.tool-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
                e.target.classList.add('active');
                this.selectedTool = e.target.dataset.type;
            });
        });

        document.getElementById('timelineDuration').addEventListener('change', (e) => {
            this.duration = parseInt(e.target.value);
            this.drawTimeline();
        });

        document.getElementById('timelineGrid').addEventListener('change', (e) => {
            this.grid = parseInt(e.target.value);
            this.drawTimeline();
        });

        document.getElementById('clearTimelineBtn').addEventListener('click', () => {
            this.events = [];
            this.selectedEvent = null;
            this.updateSelectedInfo();
            this.drawTimeline();
        });

        document.getElementById('deleteEventBtn').addEventListener('click', () => {
            if (this.selectedEvent !== null) {
                this.events.splice(this.selectedEvent, 1);
                this.selectedEvent = null;
                this.updateSelectedInfo();
                this.drawTimeline();
            }
        });

        document.getElementById('applySequenceBtn').addEventListener('click', () => {
            this.applySequence();
        });

        document.getElementById('closeEditorBtn').addEventListener('click', () => {
            this.close();
        });
    }

    handleClick(e) {
        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        if (this.selectedTool) {
            const time = Math.round((x / this.canvas.width) * this.duration / this.grid) * this.grid;
            this.addEvent(this.selectedTool, time);
            document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
            this.selectedTool = null;
            this.drawTimeline();
        } else {
            const clicked = this.findEventAt(x, y);
            this.selectedEvent = clicked;
            this.updateSelectedInfo();
            this.drawTimeline();
        }
    }

    handleMouseDown(e) {
        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const clicked = this.findEventAt(x, 0);
        
        if (clicked !== null) {
            this.selectedEvent = clicked;
            this.isDragging = true;
            this.dragStartX = x;
            this.updateSelectedInfo();
        }
    }

    handleMouseMove(e) {
        if (!this.isDragging || this.selectedEvent === null) return;
        
        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const deltaTime = Math.round((x - this.dragStartX) / this.canvas.width * this.duration / this.grid) * this.grid;
        
        if (deltaTime !== 0) {
            this.events[this.selectedEvent].start = Math.max(0, Math.min(
                this.duration - this.events[this.selectedEvent].duration,
                this.events[this.selectedEvent].start + deltaTime
            ));
            this.dragStartX = x;
            this.drawTimeline();
        }
    }

    handleMouseUp() {
        this.isDragging = false;
    }

    findEventAt(x, y) {
        const rowHeight = this.canvas.height / 7;
        
        for (let i = 0; i < this.events.length; i++) {
            const ev = this.events[i];
            const evX = (ev.start / this.duration) * this.canvas.width;
            const evW = (ev.duration / this.duration) * this.canvas.width;
            
            if (x >= evX && x <= evX + evW) {
                return i;
            }
        }
        return null;
    }

    addEvent(type, startTime) {
        const eventTypes = {
            'rf-90': { name: '90° RF', duration: 15, amplitude: 1.0, color: '#f472b6' },
            'rf-180': { name: '180° RF', duration: 15, amplitude: 1.0, color: '#ec4899' },
            'rf-slice': { name: '选层RF', duration: 15, amplitude: 0.8, color: '#a855f7' },
            'gx-encode': { name: 'Gx编码', duration: 30, amplitude: 1.0, color: '#00d4ff' },
            'gy-phase': { name: 'Gy相位', duration: 15, amplitude: 0.8, color: '#7c3aed' },
            'gz-slice': { name: 'Gz选层', duration: 20, amplitude: 0.8, color: '#10b981' },
            'gx-rewind': { name: 'Gx回绕', duration: 10, amplitude: -0.5, color: '#0ea5e9' },
            'adc': { name: 'ADC采样', duration: 20, amplitude: 0.6, color: '#fbbf24' }
        };

        const template = eventTypes[type] || { name: type, duration: 20, amplitude: 0.5, color: '#888' };
        this.events.push({
            type,
            ...template,
            start: startTime
        });
    }

    updateSelectedInfo() {
        const infoEl = document.getElementById('selectedEventInfo');
        const btn = document.getElementById('deleteEventBtn');
        
        if (this.selectedEvent !== null && this.events[this.selectedEvent]) {
            const ev = this.events[this.selectedEvent];
            infoEl.textContent = `选中: ${ev.name} | 开始: ${ev.start}ms | 持续: ${ev.duration}ms | 幅度: ${ev.amplitude.toFixed(2)}`;
            btn.disabled = false;
        } else {
            infoEl.textContent = '点击时间线选择事件';
            btn.disabled = true;
        }
    }

    drawTimeline() {
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;

        ctx.fillStyle = '#0a0a1a';
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = 1;
        for (let t = 0; t <= this.duration; t += this.grid) {
            const x = (t / this.duration) * w;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
        }

        const rows = ['RF', 'Gx', 'Gy', 'Gz', 'ADC'];
        const rowHeight = h / (rows.length + 1);
        
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        rows.forEach((label, i) => {
            const y = (i + 1) * rowHeight;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();

            ctx.fillStyle = '#64748b';
            ctx.font = '10px sans-serif';
            ctx.fillText(label, 5, y + rowHeight / 2 + 3);
        });

        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px sans-serif';
        for (let t = 0; t <= this.duration; t += this.grid * 2) {
            const x = (t / this.duration) * w;
            ctx.fillText(t + 'ms', x, 12);
        }

        const rowMap = {
            'rf-90': 0, 'rf-180': 0, 'rf-slice': 0,
            'gx-encode': 1, 'gx-rewind': 1,
            'gy-phase': 2,
            'gz-slice': 3,
            'adc': 4
        };

        this.events.forEach((ev, idx) => {
            const row = rowMap[ev.type] || 0;
            const baseY = (row + 1) * rowHeight;
            const evX = (ev.start / this.duration) * w;
            const evW = (ev.duration / this.duration) * w;
            const evH = rowHeight * 0.7 * Math.abs(ev.amplitude);

            ctx.fillStyle = ev.color + (idx === this.selectedEvent ? 'ff' : '99');
            ctx.strokeStyle = ev.color;
            ctx.lineWidth = idx === this.selectedEvent ? 2 : 1;

            if (ev.type.startsWith('rf') || ev.type === 'adc') {
                ctx.beginPath();
                ctx.roundRect(evX, baseY + rowHeight / 2 - evH / 2, evW, evH, 3);
                ctx.fill();
                ctx.stroke();
            } else {
                const midY = baseY + rowHeight / 2;
                ctx.beginPath();
                ctx.moveTo(evX, midY);
                ctx.lineTo(evX + 3, midY - evH * Math.sign(ev.amplitude));
                ctx.lineTo(evX + evW - 3, midY - evH * Math.sign(ev.amplitude));
                ctx.lineTo(evX + evW, midY);
                ctx.lineTo(evX, midY);
                ctx.fill();
                ctx.stroke();
            }

            ctx.fillStyle = '#fff';
            ctx.font = '9px sans-serif';
            ctx.fillText(ev.name, evX + 3, baseY + rowHeight / 2 + 3);
        });
    }

    applySequence() {
        const hasRF = this.events.some(e => e.type.startsWith('rf'));
        const hasADC = this.events.some(e => e.type === 'adc');
        const hasGX = this.events.some(e => e.type.startsWith('gx'));
        const hasGY = this.events.some(e => e.type.startsWith('gy'));

        if (!hasRF || !hasADC || !hasGX || !hasGY) {
            alert('完整序列需要包含: RF脉冲、Gx梯度、Gy梯度、ADC采样');
            return;
        }

        const totalTime = Math.max(...this.events.map(e => e.start + e.duration));
        this.simulator.params.te = Math.round(totalTime * 0.6);
        this.simulator.params.tr = Math.max(1000, Math.round(totalTime * 3));
        this.simulator.params.pulseSequence = 'Custom';
        
        this.simulator.updateFrameworkParams();
        this.simulator.updateUI();
        this.simulator.drawPulseSequence();
        
        alert('自定义序列已应用！');
        this.close();
    }
}

class MRIImageComparer {
    constructor(simulator) {
        this.simulator = simulator;
        this.snapshots = [];
        this.imageA = null;
        this.imageB = null;
    }

    async open() {
        document.getElementById('compareModal').classList.add('show');
        await this.loadSnapshots();
        this.bindEvents();
        this.refresh();
    }

    close() {
        document.getElementById('compareModal').classList.remove('show');
    }

    async loadSnapshots() {
        try {
            const response = await fetch('/api/snapshots');
            this.snapshots = await response.json();
            
            const selectB = document.getElementById('compareSelectB');
            selectB.innerHTML = '<option value="">选择快照...</option>';
            this.snapshots.forEach(snap => {
                const option = document.createElement('option');
                option.value = snap.id;
                option.textContent = snap.name;
                selectB.appendChild(option);
            });
        } catch (e) {
            console.error('加载快照失败:', e);
        }
    }

    bindEvents() {
        document.getElementById('compareSelectA').addEventListener('change', () => this.refresh());
        document.getElementById('compareSelectB').addEventListener('change', () => this.loadImageB());
        document.getElementById('diffMode').addEventListener('change', () => this.drawDifference());
        document.getElementById('refreshCompareBtn').addEventListener('click', () => this.refresh());
        document.getElementById('closeCompareBtn').addEventListener('click', () => this.close());
    }

    async refresh() {
        await this.drawImageA();
        if (document.getElementById('compareSelectB').value) {
            await this.loadImageB();
        } else {
            this.clearCanvas('compareCanvasB');
            this.clearCanvas('diffCanvas');
            document.getElementById('diffStats').innerHTML = '最大差异: --<br>平均差异: --<br>PSNR: -- dB';
        }
    }

    drawImageA() {
        const canvas = document.getElementById('compareCanvasA');
        const ctx = canvas.getContext('2d');
        
        ctx.drawImage(this.simulator.imageCanvas, 0, 0, 300, 300);
        
        document.getElementById('compareInfoA').innerHTML = `
            <strong>当前图像</strong><br>
            分辨率: ${this.simulator.calculateResolution().toFixed(2)} mm<br>
            梯度: ${this.simulator.params.gradientX}/${this.simulator.params.gradientY} mT/m<br>
            矩阵: ${this.simulator.params.phaseSteps}x${this.simulator.params.readoutPoints}
        `;

        this.imageA = ctx.getImageData(0, 0, 300, 300);
    }

    async loadImageB() {
        const id = document.getElementById('compareSelectB').value;
        if (!id) return;

        try {
            const snap = this.snapshots.find(s => s.id == id);
            if (snap && snap.image_data) {
                const img = await this.loadImage(snap.image_data);
                const canvas = document.getElementById('compareCanvasB');
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, 300, 300);
                
                document.getElementById('compareInfoB').innerHTML = `
                    <strong>${snap.name}</strong><br>
                    分辨率: ${snap.resolution ? snap.resolution.toFixed(2) : '--'} mm<br>
                    伪影等级: ${snap.artifact_level ? snap.artifact_level.toFixed(2) : '--'}<br>
                    ${snap.phase_steps ? `矩阵: ${snap.phase_steps}x${snap.readout_points || snap.phase_steps}` : ''}
                `;

                this.imageB = ctx.getImageData(0, 0, 300, 300);
                this.drawDifference();
            }
        } catch (e) {
            console.error('加载图像B失败:', e);
        }
    }

    loadImage(dataUrl) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = dataUrl;
        });
    }

    drawDifference() {
        if (!this.imageA || !this.imageB) return;

        const canvas = document.getElementById('diffCanvas');
        const ctx = canvas.getContext('2d');
        const mode = document.getElementById('diffMode').value;
        const diffData = ctx.createImageData(300, 300);
        
        let maxDiff = 0;
        let totalDiff = 0;
        let mse = 0;
        let count = 0;

        for (let i = 0; i < this.imageA.data.length; i += 4) {
            const grayA = (this.imageA.data[i] + this.imageA.data[i + 1] + this.imageA.data[i + 2]) / 3;
            const grayB = (this.imageB.data[i] + this.imageB.data[i + 1] + this.imageB.data[i + 2]) / 3;
            
            let diff;
            if (mode === 'absolute') {
                diff = Math.abs(grayA - grayB);
            } else if (mode === 'relative') {
                diff = grayA > 0 ? Math.abs(grayA - grayB) / grayA * 100 : 0;
                diff = Math.min(255, diff);
            } else {
                diff = grayA - grayB + 128;
                diff = Math.max(0, Math.min(255, diff));
            }

            if (mode === 'subtraction') {
                if (diff > 128) {
                    diffData.data[i] = 255;
                    diffData.data[i + 1] = Math.round(255 - (diff - 128) * 2);
                    diffData.data[i + 2] = Math.round(255 - (diff - 128) * 2);
                } else {
                    diffData.data[i] = Math.round(255 - (128 - diff) * 2);
                    diffData.data[i + 1] = Math.round(255 - (128 - diff) * 2);
                    diffData.data[i + 2] = 255;
                }
            } else {
                const intensity = Math.round(diff);
                diffData.data[i] = intensity;
                diffData.data[i + 1] = intensity > 128 ? 255 - intensity : intensity;
                diffData.data[i + 2] = Math.round(255 - intensity);
            }
            diffData.data[i + 3] = 255;

            const absDiff = Math.abs(grayA - grayB);
            maxDiff = Math.max(maxDiff, absDiff);
            totalDiff += absDiff;
            mse += absDiff * absDiff;
            count++;
        }

        ctx.putImageData(diffData, 0, 0);

        const avgDiff = count > 0 ? totalDiff / count : 0;
        const mseVal = count > 0 ? mse / count : 0;
        const psnr = mseVal > 0 ? 10 * Math.log10((255 * 255) / mseVal) : 100;

        document.getElementById('diffStats').innerHTML = `
            最大差异: ${maxDiff.toFixed(1)}<br>
            平均差异: ${avgDiff.toFixed(2)}<br>
            PSNR: ${psnr.toFixed(2)} dB
        `;
    }

    clearCanvas(canvasId) {
        const canvas = document.getElementById(canvasId);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#0a0a1a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
}

class MRISequenceOptimizer {
    constructor(simulator) {
        this.simulator = simulator;
    }

    init() {
        document.getElementById('targetResolution').addEventListener('input', (e) => {
            document.getElementById('targetResolutionValue').textContent = parseFloat(e.target.value).toFixed(1);
        });

        document.getElementById('targetSNR').addEventListener('input', (e) => {
            document.getElementById('targetSNRValue').textContent = e.target.value;
        });

        document.getElementById('maxScanTime').addEventListener('input', (e) => {
            document.getElementById('maxScanTimeValue').textContent = e.target.value + 's';
        });

        document.getElementById('optimizeBtn').addEventListener('click', () => this.optimize());
        document.getElementById('analyzeBtn').addEventListener('click', () => this.analyzeArtifacts());
    }

    async optimize() {
        const btn = document.getElementById('optimizeBtn');
        btn.disabled = true;
        btn.textContent = '优化中...';

        try {
            const response = await fetch('/api/optimize-sequence', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    targetResolution: parseFloat(document.getElementById('targetResolution').value),
                    targetSNR: parseInt(document.getElementById('targetSNR').value),
                    maxScanTime: parseInt(document.getElementById('maxScanTime').value)
                })
            });

            const result = await response.json();
            
            const resultEl = document.getElementById('optimizeResult');
            resultEl.style.display = 'block';
            
            let html = `<h5>✅ 优化完成</h5>`;
            html += `<div class="metric-row"><span>预估分辨率:</span><strong>${result.metrics.estimated_resolution} mm</strong></div>`;
            html += `<div class="metric-row"><span>预估信噪比:</span><strong>${result.metrics.estimated_snr}</strong></div>`;
            html += `<div class="metric-row"><span>预估扫描时间:</span><strong>${result.metrics.estimated_scan_time} s</strong></div>`;
            
            if (result.recommendations.length > 0) {
                result.recommendations.forEach(rec => {
                    html += `<div class="recommendation">${rec}</div>`;
                });
            }
            
            html += `<button id="applyOptimizedBtn" class="btn btn-accent btn-full" style="margin-top:10px;">应用优化参数</button>`;
            resultEl.innerHTML = html;

            document.getElementById('applyOptimizedBtn').addEventListener('click', () => {
                const p = result.parameters;
                this.simulator.params.gradientX = p.gradient_x;
                this.simulator.params.gradientY = p.gradient_y;
                this.simulator.params.gradientZ = p.gradient_z;
                this.simulator.params.gradientNonlinearity = p.gradient_nonlinearity;
                this.simulator.params.phaseSteps = p.phase_encoding_steps;
                this.simulator.params.readoutPoints = p.readout_points;
                this.simulator.params.te = p.te;
                this.simulator.params.tr = p.tr;
                
                this.simulator.updateFrameworkParams();
                this.simulator.updateUI();
                this.simulator.resetScan();
            });

        } catch (e) {
            console.error('优化失败:', e);
            alert('优化失败，请重试');
        }

        btn.disabled = false;
        btn.textContent = '🚀 自动优化参数';
    }

    async analyzeArtifacts() {
        const btn = document.getElementById('analyzeBtn');
        btn.disabled = true;
        btn.textContent = '分析中...';

        try {
            const response = await fetch('/api/analyze-artifacts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    phase_encoding_steps: this.simulator.params.phaseSteps,
                    readout_points: this.simulator.params.readoutPoints,
                    gradient_x: this.simulator.params.gradientX,
                    gradient_y: this.simulator.params.gradientY,
                    gradient_nonlinearity: this.simulator.params.gradientNonlinearity,
                    te: this.simulator.params.te,
                    tr: this.simulator.params.tr,
                    pulse_sequence: this.simulator.params.pulseSequence
                })
            });

            const result = await response.json();
            
            const resultEl = document.getElementById('artifactResult');
            resultEl.style.display = 'block';
            
            let html = `<h5>📊 伪影分析报告</h5>`;
            html += `<div class="metric-row"><span>整体图像质量:</span><strong style="color:#10b981;">${result.overall_quality}/100</strong></div>`;
            html += `<div class="metric-row"><span>总伪影评分:</span><strong style="color:#ef4444;">${result.total_artifact_score}</strong></div>`;
            html += `<div class="metric-row"><span>严重/中等/轻微:</span><strong>${result.summary.high_count}/${result.summary.medium_count}/${result.summary.low_count}</strong></div>`;
            
            html += `<div style="margin-top:15px;">`;
            result.artifacts.forEach(art => {
                html += `<div class="artifact-item ${art.severity}">`;
                html += `<strong>${art.name}</strong> (${art.level.toFixed(1)}/10)<br>`;
                html += `<small>${art.description}<br>`;
                html += `<em>原因: ${art.cause}</em><br>`;
                html += `<span style="color:#10b981;">💡 ${art.improvement}</span>`;
                html += `</small></div>`;
            });
            html += `</div>`;

            if (result.recommendations.length > 0) {
                result.recommendations.forEach(rec => {
                    html += `<div class="recommendation">${rec}</div>`;
                });
            }
            
            resultEl.innerHTML = html;

        } catch (e) {
            console.error('分析失败:', e);
            alert('分析失败，请重试');
        }

        btn.disabled = false;
        btn.textContent = '📊 分析伪影来源';
    }
}
