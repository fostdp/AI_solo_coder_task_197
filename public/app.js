class MRISimulator {
    constructor() {
        const Framework = window.MRIFramework;
        this.ComplexNumber = Framework.ComplexNumber;
        this.KSpace = Framework.KSpace;
        this.GradientField = Framework.GradientField;
        this.Phantom = Framework.Phantom;
        this.ArtifactSimulator = Framework.ArtifactSimulator;
        this.ImageReconstructor = Framework.ImageReconstructor;
        this.MRISequence = Framework.MRISequence;
        this.MRIAccelerator = Framework.MRIAccelerator;

        this.params = {
            gradientX: 20,
            gradientY: 20,
            gradientZ: 5,
            gradientNonlinearity: 10,
            pulseSequence: 'SE',
            phaseSteps: 128,
            readoutPoints: 128,
            te: 100,
            tr: 2000,
            animSpeed: 5
        };

        this.sequence = null;
        this.gradientField = null;
        this.phantom = null;
        this.kSpace = null;
        this.artifactSimulator = null;
        this.reconstructor = null;

        this.currentPhaseLine = 0;
        this.isScanning = false;
        this.isPaused = false;
        this.scanInterval = null;
        this.currentSequenceId = null;

        this.init();
    }

    init() {
        this.initCanvases();
        this.initFramework();
        this.initEventListeners();
        this.drawAll();
        this.loadSequences();
        this.loadSnapshots();
        this.initExtensions();
    }

    initExtensions() {
        this.optimizer = new MRISequenceOptimizer(this);
        this.optimizer.init();

        this.sequenceEditor = new MRISequenceEditor(this);

        this.imageComparer = new MRIImageComparer(this);

        document.getElementById('openEditorBtn').addEventListener('click', () => {
            this.sequenceEditor.open();
        });

        document.getElementById('openCompareBtn').addEventListener('click', () => {
            this.imageComparer.open();
        });
    }

    initFramework() {
        this.gradientField = new this.GradientField({
            gx: this.params.gradientX,
            gy: this.params.gradientY,
            gz: this.params.gradientZ,
            nonlinearity: this.params.gradientNonlinearity
        });

        this.phantom = new this.Phantom(128, 'simple');
        this.kSpace = new this.KSpace(this.params.phaseSteps, this.params.readoutPoints);
        this.artifactSimulator = new this.ArtifactSimulator();
        this.reconstructor = new this.ImageReconstructor();
        this.sequence = new this.MRISequence({
            gradientField: this.gradientField,
            pulseType: this.params.pulseSequence,
            phaseSteps: this.params.phaseSteps,
            readoutPoints: this.params.readoutPoints,
            TE: this.params.te,
            TR: this.params.tr
        });
    }

    updateFrameworkParams() {
        this.gradientField.gx = this.params.gradientX;
        this.gradientField.gy = this.params.gradientY;
        this.gradientField.gz = this.params.gradientZ;
        this.gradientField.nonlinearity = this.params.gradientNonlinearity;

        this.sequence.gradientField = this.gradientField;
        this.sequence.pulseType = this.params.pulseSequence;
        this.sequence.phaseSteps = this.params.phaseSteps;
        this.sequence.readoutPoints = this.params.readoutPoints;
        this.sequence.TE = this.params.te;
        this.sequence.TR = this.params.tr;

        if (this.kSpace.phaseSteps !== this.params.phaseSteps ||
            this.kSpace.readoutPoints !== this.params.readoutPoints) {
            this.kSpace = new this.KSpace(this.params.phaseSteps, this.params.readoutPoints);
            this.currentPhaseLine = 0;
        }
    }

    initCanvases() {
        this.coilCanvas = document.getElementById('coilCanvas');
        this.coilCtx = this.coilCanvas.getContext('2d');
        this.kspaceCanvas = document.getElementById('kspaceCanvas');
        this.kspaceCtx = this.kspaceCanvas.getContext('2d');
        this.imageCanvas = document.getElementById('imageCanvas');
        this.imageCtx = this.imageCanvas.getContext('2d');
        this.pulseCanvas = document.getElementById('pulseCanvas');
        this.pulseCtx = this.pulseCanvas.getContext('2d');
    }

    initEventListeners() {
        document.getElementById('gradientX').addEventListener('input', (e) => {
            this.params.gradientX = parseInt(e.target.value);
            document.getElementById('gradientXValue').textContent = this.params.gradientX;
            this.updateFrameworkParams();
            this.updateFieldInfo();
            this.drawCoilAndPhantom();
        });
        document.getElementById('gradientY').addEventListener('input', (e) => {
            this.params.gradientY = parseInt(e.target.value);
            document.getElementById('gradientYValue').textContent = this.params.gradientY;
            this.updateFrameworkParams();
            this.updateFieldInfo();
            this.drawCoilAndPhantom();
        });
        document.getElementById('gradientZ').addEventListener('input', (e) => {
            this.params.gradientZ = parseInt(e.target.value);
            document.getElementById('gradientZValue').textContent = this.params.gradientZ;
            this.updateFrameworkParams();
            this.updateFieldInfo();
            this.drawCoilAndPhantom();
        });
        document.getElementById('gradientNonlinearity').addEventListener('input', (e) => {
            this.params.gradientNonlinearity = parseInt(e.target.value);
            document.getElementById('gradientNonlinearityValue').textContent = this.params.gradientNonlinearity + '%';
            this.updateFrameworkParams();
            this.updateFieldInfo();
            this.drawCoilAndPhantom();
        });
        document.querySelectorAll('input[name="pulseSequence"]').forEach(radio => {
            radio.addEventListener('change', (e) => {
                this.params.pulseSequence = e.target.value;
                this.updateFrameworkParams();
                document.getElementById('sequenceType').textContent = this.params.pulseSequence;
                this.drawPulseSequence();
            });
        });
        document.getElementById('phaseSteps').addEventListener('input', (e) => {
            this.params.phaseSteps = parseInt(e.target.value);
            document.getElementById('phaseStepsValue').textContent = this.params.phaseSteps;
            this.updateFrameworkParams();
            this.updateResolution();
        });
        document.getElementById('readoutPoints').addEventListener('input', (e) => {
            this.params.readoutPoints = parseInt(e.target.value);
            document.getElementById('readoutPointsValue').textContent = this.params.readoutPoints;
            this.updateFrameworkParams();
            this.updateResolution();
        });
        document.getElementById('te').addEventListener('input', (e) => {
            this.params.te = parseInt(e.target.value);
            document.getElementById('teValue').textContent = this.params.te;
            this.updateFrameworkParams();
            this.drawPulseSequence();
        });
        document.getElementById('tr').addEventListener('input', (e) => {
            this.params.tr = parseInt(e.target.value);
            document.getElementById('trValue').textContent = this.params.tr;
            this.updateFrameworkParams();
            this.drawPulseSequence();
            this.updateScanTime();
        });
        document.getElementById('animSpeed').addEventListener('input', (e) => {
            this.params.animSpeed = parseInt(e.target.value);
            document.getElementById('animSpeedValue').textContent = this.params.animSpeed + 'x';
        });
        document.getElementById('startScanBtn').addEventListener('click', () => this.startScan());
        document.getElementById('pauseScanBtn').addEventListener('click', () => this.togglePause());
        document.getElementById('resetScanBtn').addEventListener('click', () => this.resetScan());
        document.getElementById('saveSequenceBtn').addEventListener('click', () => this.showSaveModal());
        document.getElementById('deleteSequenceBtn').addEventListener('click', () => this.deleteSequence());
        document.getElementById('confirmSaveBtn').addEventListener('click', () => this.saveSequence());
        document.getElementById('cancelSaveBtn').addEventListener('click', () => this.hideSaveModal());
        document.getElementById('sequenceSelect').addEventListener('change', (e) => this.loadSequence(e.target.value));
        document.getElementById('saveSnapshotBtn').addEventListener('click', () => this.saveSnapshot());
    }

    calculateArtifactLevel() {
        return this.artifactSimulator.calculateArtifactLevel({
            kSpaceSize: Math.min(this.params.phaseSteps, this.params.readoutPoints),
            phantomSize: this.phantom.size,
            gradientNonlinearity: this.params.gradientNonlinearity
        });
    }

    calculateResolution() {
        return this.sequence.calculateResolution();
    }

    updateFieldInfo() {
        const avgField = this.gradientField.calculateField(0, 0) * 1000;
        const uniformity = this.gradientField.getUniformity();
        document.getElementById('fieldStrength').textContent = avgField.toFixed(1);
        document.getElementById('fieldUniformity').textContent = Math.max(0, uniformity).toFixed(1);
    }

    updateResolution() {
        const res = this.calculateResolution();
        document.getElementById('resolution').textContent = res.toFixed(2);
    }

    updateScanTime() {
        const scanTime = this.sequence.calculateScanTime();
        document.getElementById('totalScanTime').textContent = scanTime.toFixed(1);
    }

    fillKSpaceLine(phaseLine) {
        const line = this.MRIAccelerator.fillKSpaceLine(this.sequence, this.phantom, phaseLine);
        this.kSpace.fillLine(phaseLine, line);
    }

    reconstructImage() {
        const kSpaceCopy = this.kSpace.clone();
        const image = this.reconstructor.reconstructFast(kSpaceCopy);
        const normalized = this.reconstructor.normalizeImage(image);
        const size = normalized.length;
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = size;
        tempCanvas.height = size;
        const tempCtx = tempCanvas.getContext('2d');
        const imageData = tempCtx.createImageData(size, size);

        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const idx = (y * size + x) * 4;
                const val = Math.floor(normalized[y][x] * 255);
                imageData.data[idx] = val;
                imageData.data[idx + 1] = val;
                imageData.data[idx + 2] = Math.min(255, Math.floor(val * 1.2));
                imageData.data[idx + 3] = 255;
            }
        }

        tempCtx.putImageData(imageData, 0, 0);
        this.imageCtx.drawImage(tempCanvas, 0, 0, 400, 400);
        document.getElementById('artifactLevel').textContent = this.calculateArtifactLevel().toFixed(2);
    }

    drawCoilAndPhantom() {
        const ctx = this.coilCtx;
        const w = this.coilCanvas.width;
        const h = this.coilCanvas.height;

        ctx.clearRect(0, 0, w, h);

        const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        gradient.addColorStop(0, 'rgba(0, 212, 255, 0.1)');
        gradient.addColorStop(0.5, 'rgba(124, 58, 237, 0.1)');
        gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(0, 212, 255, 0.5)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(w / 2, h / 2, 160, 160, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(124, 58, 237, 0.6)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.ellipse(w / 2, h / 2, 150 - i * 20, 150 - i * 20, 0, 0, Math.PI * 2);
            ctx.stroke();
        }

        ctx.strokeStyle = 'rgba(244, 114, 182, 0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(50, h / 2);
        ctx.lineTo(w - 50, h / 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(w / 2, 50);
        ctx.lineTo(w / 2, h - 50);
        ctx.stroke();

        const nonlinearFactor = this.params.gradientNonlinearity / 100;
        for (let i = 0; i < 8; i++) {
            const angle = (i / 8) * Math.PI * 2;
            const r1 = 60;
            const r2 = 140;
            const distortion = 1 + nonlinearFactor * (r2 / 100) * (r2 / 100);
            const x1 = w / 2 + Math.cos(angle) * r1;
            const y1 = h / 2 + Math.sin(angle) * r1;
            const x2 = w / 2 + Math.cos(angle) * r2 * distortion;
            const y2 = h / 2 + Math.sin(angle) * r2 * distortion;

            const fieldStrength = this.gradientField.calculateField((x2 - w / 2) / 20, (y2 - h / 2) / 20);
            const hue = (fieldStrength - 1.5) * 200 + 200;

            ctx.strokeStyle = `hsla(${hue}, 80%, 60%, 0.6)`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();

            ctx.fillStyle = `hsla(${hue}, 80%, 60%, 0.8)`;
            ctx.beginPath();
            ctx.arc(x2, y2, 4, 0, Math.PI * 2);
            ctx.fill();
        }

        const phantomSize = 128;
        const phantomX = (w - phantomSize) / 2;
        const phantomY = (h - phantomSize) / 2;
        const phantomData = this.phantom.toArray();

        for (let y = 0; y < phantomSize; y++) {
            for (let x = 0; x < phantomSize; x++) {
                const val = phantomData[y][x];
                if (val > 0) {
                    ctx.fillStyle = `rgba(100, 200, 255, ${val * 0.8})`;
                    ctx.fillRect(phantomX + x, phantomY + y, 1, 1);
                }
            }
        }

        if (nonlinearFactor > 0.05) {
            ctx.strokeStyle = 'rgba(255, 100, 100, 0.4)';
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 3]);
            for (let r = 30; r <= 60; r += 15) {
                ctx.beginPath();
                const distortedR = r * (1 + nonlinearFactor * (r / 50) * (r / 50));
                ctx.ellipse(w / 2, h / 2, distortedR, distortedR, 0, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.setLineDash([]);
        }

        ctx.fillStyle = '#00d4ff';
        ctx.font = '12px sans-serif';
        ctx.fillText('X+', w - 30, h / 2 + 5);
        ctx.fillText('X-', 20, h / 2 + 5);
        ctx.fillText('Y+', w / 2 - 10, 25);
        ctx.fillText('Y-', w / 2 - 10, h - 15);

        if (nonlinearFactor > 0.01) {
            ctx.fillStyle = '#ff6b6b';
            ctx.font = '10px sans-serif';
            ctx.fillText(`非线性: ${this.params.gradientNonlinearity}%`, 10, 20);
        }
    }

    drawKSpace() {
        const ctx = this.kspaceCtx;
        const w = this.kspaceCanvas.width;
        const h = this.kspaceCanvas.height;

        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#0a0a1a';
        ctx.fillRect(0, 0, w, h);

        const scaleX = w / this.kSpace.readoutPoints;
        const scaleY = h / this.kSpace.phaseSteps;

        const magnitudes = this.kSpace.getMagnitudeMatrix();
        let maxMag = 0;
        for (let y = 0; y < magnitudes.length; y++) {
            for (let x = 0; x < magnitudes[y].length; x++) {
                if (this.kSpace.filled[y] && this.kSpace.filled[y][x]) {
                    if (magnitudes[y][x] > maxMag) maxMag = magnitudes[y][x];
                }
            }
        }

        for (let y = 0; y < this.kSpace.phaseSteps; y++) {
            for (let x = 0; x < this.kSpace.readoutPoints; x++) {
                if (this.kSpace.filled[y] && this.kSpace.filled[y][x]) {
                    const mag = magnitudes[y][x];
                    const normalized = maxMag > 0 ? Math.log(mag + 1) / Math.log(maxMag + 1) : 0;
                    const hue = normalized * 60 + 180;
                    ctx.fillStyle = `hsla(${hue}, 80%, ${30 + normalized * 50}%, 1)`;
                    ctx.fillRect(x * scaleX, y * scaleY, Math.ceil(scaleX), Math.ceil(scaleY));
                }
            }
        }

        if (this.isScanning && this.currentPhaseLine < this.kSpace.phaseSteps) {
            ctx.fillStyle = 'rgba(255, 100, 100, 0.5)';
            ctx.fillRect(0, this.currentPhaseLine * scaleY, w, Math.ceil(scaleY));
        }

        ctx.strokeStyle = 'rgba(0, 212, 255, 0.3)';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(w / 2, 0);
        ctx.lineTo(w / 2, h);
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
        ctx.stroke();
        ctx.setLineDash([]);

        const kSpaceSize = Math.min(this.kSpace.phaseSteps, this.kSpace.readoutPoints);
        if (kSpaceSize < this.phantom.size) {
            ctx.strokeStyle = 'rgba(255, 200, 100, 0.5)';
            ctx.lineWidth = 2;
            const margin = (w - kSpaceSize * scaleX) / 2;
            ctx.strokeRect(margin, margin, kSpaceSize * scaleX, kSpaceSize * scaleY);
            ctx.fillStyle = '#ffc864';
            ctx.font = '10px sans-serif';
            ctx.fillText(`截断: ${kSpaceSize}x${kSpaceSize}`, 10, 20);
        }

        const progress = this.kSpace.getFilledPercentage();
        document.getElementById('kspaceProgress').textContent = progress.toFixed(1);
        document.getElementById('currentPhaseLine').textContent = this.currentPhaseLine;
    }

    drawPulseSequence() {
        const ctx = this.pulseCtx;
        const w = this.pulseCanvas.width;
        const h = this.pulseCanvas.height;

        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#0a0a1a';
        ctx.fillRect(0, 0, w, h);

        const padding = 60;
        const plotHeight = (h - padding * 2) / 4;
        const trWidth = (w - padding * 2);

        const pulseColors = {
            rf: '#f472b6',
            gx: '#00d4ff',
            gy: '#7c3aed',
            signal: '#10b981'
        };

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 4; i++) {
            ctx.beginPath();
            ctx.moveTo(padding, padding + i * plotHeight);
            ctx.lineTo(w - padding, padding + i * plotHeight);
            ctx.stroke();
        }

        ctx.fillStyle = '#94a3b8';
        ctx.font = '12px sans-serif';
        ctx.fillText('RF', 10, padding + plotHeight / 2);
        ctx.fillText('Gx', 10, padding + plotHeight * 1.5);
        ctx.fillText('Gy', 10, padding + plotHeight * 2.5);
        ctx.fillText('Signal', 10, padding + plotHeight * 3.5);

        const rfCenter = padding + trWidth * 0.15;
        const rfWidth = 30;
        const rfHeight = plotHeight * 0.7;
        const seq = this.params.pulseSequence;

        ctx.fillStyle = pulseColors.rf;
        if (seq === 'SE') {
            this.drawRFPulse(ctx, rfCenter, padding + plotHeight / 2, rfWidth, rfHeight, true);
            this.drawRFPulse(ctx, rfCenter + trWidth * 0.3, padding + plotHeight / 2, rfWidth * 0.7, rfHeight * 0.5, false);
        } else if (seq === 'GRE') {
            this.drawRFPulse(ctx, rfCenter, padding + plotHeight / 2, rfWidth, rfHeight * 0.6, true);
        } else if (seq === 'EPI') {
            for (let i = 0; i < 4; i++) {
                this.drawRFPulse(ctx, rfCenter + i * trWidth * 0.15, padding + plotHeight / 2, rfWidth * 0.5, rfHeight * 0.4, true);
            }
        }

        ctx.fillStyle = pulseColors.gx;
        const gxBaseY = padding + plotHeight * 1.5;
        const gxHeight = plotHeight * 0.5;
        if (seq === 'EPI') {
            for (let i = 0; i < 8; i++) {
                const polarity = i % 2 === 0 ? 1 : -1;
                const startX = padding + trWidth * (0.3 + i * 0.08);
                ctx.fillRect(startX, gxBaseY - polarity * gxHeight / 2, trWidth * 0.07, polarity * gxHeight);
            }
        } else {
            ctx.fillRect(padding + trWidth * 0.25, gxBaseY - gxHeight / 2, trWidth * 0.4, gxHeight);
        }

        ctx.fillStyle = pulseColors.gy;
        const gyBaseY = padding + plotHeight * 2.5;
        const gyHeight = plotHeight * 0.5;
        const phaseStep = this.currentPhaseLine / this.params.phaseSteps;
        const gyAmplitude = (phaseStep - 0.5) * 2;
        ctx.fillRect(padding + trWidth * 0.1, gyBaseY - gyHeight / 2 * gyAmplitude - gyHeight * 0.1, trWidth * 0.15, gyHeight * gyAmplitude + gyHeight * 0.2);

        ctx.fillStyle = pulseColors.signal;
        const signalBaseY = padding + plotHeight * 3.5;
        const signalHeight = plotHeight * 0.6;
        ctx.beginPath();
        ctx.moveTo(padding + trWidth * 0.3, signalBaseY);

        if (seq === 'EPI') {
            for (let i = 0; i <= 20; i++) {
                const x = padding + trWidth * (0.3 + i * 0.03);
                const y = signalBaseY + Math.sin(i * Math.PI / 2) * signalHeight * (1 - i / 25);
                ctx.lineTo(x, y);
            }
        } else {
            for (let i = 0; i <= 30; i++) {
                const x = padding + trWidth * (0.3 + i * 0.015);
                const y = signalBaseY + Math.sin(i * Math.PI / 5) * signalHeight * Math.exp(-i / 20);
                ctx.lineTo(x, y);
            }
        }
        ctx.strokeStyle = pulseColors.signal;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px sans-serif';
        ctx.fillText('TE', padding + trWidth * 0.45, h - 35);
        ctx.fillText('TR', padding + trWidth * 0.8, h - 35);

        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padding + trWidth * 0.15, h - 30);
        ctx.lineTo(padding + trWidth * 0.55, h - 30);
        ctx.moveTo(padding + trWidth * 0.1, h - 15);
        ctx.lineTo(padding + trWidth * 0.9, h - 15);
        ctx.stroke();

        const currentScanTime = (this.currentPhaseLine * this.params.tr) / 1000;
        document.getElementById('scanTime').textContent = currentScanTime.toFixed(1);
    }

    drawRFPulse(ctx, x, y, width, height, positive) {
        ctx.beginPath();
        const polarity = positive ? 1 : -1;
        for (let i = 0; i <= width; i++) {
            const phase = (i / width) * Math.PI * 2;
            const amp = Math.sin(i / width * Math.PI);
            const yOffset = Math.sin(phase * 3) * amp * height / 2 * polarity;
            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x + i, y + yOffset);
            }
        }
        ctx.lineWidth = 2;
        ctx.stroke();
    }

    drawAll() {
        this.drawCoilAndPhantom();
        this.drawKSpace();
        this.reconstructImage();
        this.drawPulseSequence();
        this.updateFieldInfo();
        this.updateResolution();
        this.updateScanTime();
    }

    startScan() {
        if (this.isScanning && !this.isPaused) return;

        if (this.isPaused) {
            this.isPaused = false;
            this.isScanning = true;
        } else {
            this.kSpace = new this.KSpace(this.params.phaseSteps, this.params.readoutPoints);
            this.currentPhaseLine = 0;
            this.isScanning = true;
        }

        document.getElementById('startScanBtn').disabled = true;
        document.getElementById('pauseScanBtn').disabled = false;
        document.getElementById('statusText').textContent = '扫描中...';

        const interval = 100 / this.params.animSpeed;
        const linesPerStep = Math.max(1, Math.floor(this.params.animSpeed / 2));

        this.scanInterval = setInterval(() => {
            if (!this.isScanning || this.isPaused) return;

            for (let i = 0; i < linesPerStep && this.currentPhaseLine < this.params.phaseSteps; i++) {
                this.fillKSpaceLine(this.currentPhaseLine);
                this.currentPhaseLine++;
            }

            this.drawKSpace();
            this.reconstructImage();
            this.drawPulseSequence();

            if (this.currentPhaseLine >= this.params.phaseSteps) {
                this.completeScan();
            }
        }, interval);
    }

    togglePause() {
        if (!this.isScanning) return;

        this.isPaused = !this.isPaused;
        document.getElementById('pauseScanBtn').textContent = this.isPaused ? '▶ 继续' : '⏸ 暂停';
        document.getElementById('statusText').textContent = this.isPaused ? '已暂停' : '扫描中...';
    }

    resetScan() {
        this.isScanning = false;
        this.isPaused = false;
        if (this.scanInterval) {
            clearInterval(this.scanInterval);
            this.scanInterval = null;
        }
        this.kSpace = new this.KSpace(this.params.phaseSteps, this.params.readoutPoints);
        this.currentPhaseLine = 0;
        this.drawAll();

        document.getElementById('startScanBtn').disabled = false;
        document.getElementById('pauseScanBtn').disabled = true;
        document.getElementById('pauseScanBtn').textContent = '⏸ 暂停';
        document.getElementById('statusText').textContent = '就绪';
    }

    completeScan() {
        this.isScanning = false;
        if (this.scanInterval) {
            clearInterval(this.scanInterval);
            this.scanInterval = null;
        }

        document.getElementById('startScanBtn').disabled = false;
        document.getElementById('pauseScanBtn').disabled = true;
        document.getElementById('pauseScanBtn').textContent = '⏸ 暂停';
        document.getElementById('statusText').textContent = '扫描完成';

        const snr = this.sequence.calculateSNR() - this.calculateArtifactLevel() * 5;
        document.getElementById('snr').textContent = snr.toFixed(1);
    }

    serializeKSpace() {
        return this.kSpace.serialize();
    }

    deserializeKSpace(kspaceJson) {
        try {
            this.kSpace = this.KSpace.deserialize(kspaceJson);
            this.params.phaseSteps = this.kSpace.phaseSteps;
            this.params.readoutPoints = this.kSpace.readoutPoints;
            return true;
        } catch (e) {
            console.error('k空间数据解析失败:', e);
            return false;
        }
    }

    async loadSequences() {
        try {
            const response = await fetch('/api/sequences');
            const sequences = await response.json();
            const select = document.getElementById('sequenceSelect');
            select.innerHTML = '<option value="">-- 选择预设序列 --</option>';
            sequences.forEach(seq => {
                const option = document.createElement('option');
                option.value = seq.id;
                option.textContent = seq.name;
                select.appendChild(option);
            });
        } catch (error) {
            console.error('加载序列失败:', error);
        }
    }

    async loadSequence(id) {
        if (!id) return;
        try {
            const response = await fetch(`/api/sequences/${id}`);
            const seq = await response.json();
            this.currentSequenceId = seq.id;

            this.params.gradientX = seq.gradient_x;
            this.params.gradientY = seq.gradient_y;
            this.params.gradientZ = seq.gradient_z;
            this.params.gradientNonlinearity = seq.gradient_nonlinearity || 10;
            this.params.pulseSequence = seq.pulse_sequence;
            this.params.phaseSteps = seq.phase_encoding_steps;
            this.params.readoutPoints = seq.readout_points;
            this.params.te = seq.te;
            this.params.tr = seq.tr;

            this.updateFrameworkParams();
            this.updateUI();
            this.resetScan();
        } catch (error) {
            console.error('加载序列失败:', error);
        }
    }

    updateUI() {
        document.getElementById('gradientX').value = this.params.gradientX;
        document.getElementById('gradientXValue').textContent = this.params.gradientX;
        document.getElementById('gradientY').value = this.params.gradientY;
        document.getElementById('gradientYValue').textContent = this.params.gradientY;
        document.getElementById('gradientZ').value = this.params.gradientZ;
        document.getElementById('gradientZValue').textContent = this.params.gradientZ;
        document.getElementById('gradientNonlinearity').value = this.params.gradientNonlinearity;
        document.getElementById('gradientNonlinearityValue').textContent = this.params.gradientNonlinearity + '%';

        document.querySelectorAll('input[name="pulseSequence"]').forEach(radio => {
            radio.checked = radio.value === this.params.pulseSequence;
        });
        document.getElementById('sequenceType').textContent = this.params.pulseSequence;

        document.getElementById('phaseSteps').value = this.params.phaseSteps;
        document.getElementById('phaseStepsValue').textContent = this.params.phaseSteps;
        document.getElementById('readoutPoints').value = this.params.readoutPoints;
        document.getElementById('readoutPointsValue').textContent = this.params.readoutPoints;
        document.getElementById('te').value = this.params.te;
        document.getElementById('teValue').textContent = this.params.te;
        document.getElementById('tr').value = this.params.tr;
        document.getElementById('trValue').textContent = this.params.tr;
    }

    showSaveModal() {
        document.getElementById('saveModal').classList.add('show');
        document.getElementById('sequenceName').value = '';
        document.getElementById('sequenceName').focus();
    }

    hideSaveModal() {
        document.getElementById('saveModal').classList.remove('show');
    }

    async saveSequence() {
        const name = document.getElementById('sequenceName').value.trim();
        if (!name) {
            alert('请输入序列名称');
            return;
        }

        try {
            const response = await fetch('/api/sequences', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(this.sequence.toAPIFormat())
            });
            const result = await response.json();
            alert(result.message);
            this.hideSaveModal();
            this.loadSequences();
        } catch (error) {
            console.error('保存序列失败:', error);
            alert('保存失败');
        }
    }

    async deleteSequence() {
        const select = document.getElementById('sequenceSelect');
        const id = select.value;
        if (!id) {
            alert('请选择要删除的序列');
            return;
        }
        if (!confirm('确定要删除这个序列吗？')) return;

        try {
            await fetch(`/api/sequences/${id}`, { method: 'DELETE' });
            this.loadSequences();
            this.currentSequenceId = null;
            alert('删除成功');
        } catch (error) {
            console.error('删除序列失败:', error);
            alert('删除失败');
        }
    }

    async saveSnapshot() {
        try {
            const imageData = this.imageCanvas.toDataURL('image/png');
            const kspaceImageData = this.kspaceCanvas.toDataURL('image/png');
            const kspaceRawData = this.serializeKSpace();

            const response = await fetch('/api/snapshots', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    sequence_id: this.currentSequenceId,
                    name: `快照 ${new Date().toLocaleTimeString()}`,
                    image_data: imageData,
                    kspace_data: kspaceImageData,
                    kspace_raw: kspaceRawData,
                    resolution: this.calculateResolution(),
                    artifact_level: this.calculateArtifactLevel(),
                    phase_steps: this.params.phaseSteps,
                    readout_points: this.params.readoutPoints
                })
            });
            const result = await response.json();
            alert(result.message);
            this.loadSnapshots();
        } catch (error) {
            console.error('保存快照失败:', error);
            alert('保存失败');
        }
    }

    async loadKSpaceFromSnapshot(snapshotId) {
        try {
            const response = await fetch(`/api/snapshots/${snapshotId}`);
            const snapshot = await response.json();

            if (snapshot.kspace_raw) {
                if (this.deserializeKSpace(snapshot.kspace_raw)) {
                    this.updateUI();
                    this.drawKSpace();
                    this.reconstructImage();
                    alert('k空间数据已加载并重建');
                }
            } else {
                alert('该快照不包含原始k空间数据');
            }
        } catch (error) {
            console.error('加载k空间失败:', error);
            alert('加载失败');
        }
    }

    async loadSnapshots() {
        try {
            const response = await fetch('/api/snapshots');
            const snapshots = await response.json();
            const container = document.getElementById('snapshotList');
            container.innerHTML = '';

            snapshots.slice(0, 5).forEach(snap => {
                const div = document.createElement('div');
                div.className = 'snapshot-item';
                div.innerHTML = `
                    <div style="flex:1;cursor:pointer;" class="snapshot-name">${snap.name}</div>
                    <div style="display:flex;gap:4px;">
                        <button class="btn btn-secondary load-kspace-btn" data-id="${snap.id}" title="加载k空间">加载</button>
                        <button class="btn btn-danger delete-snapshot-btn" data-id="${snap.id}">删除</button>
                    </div>
                `;
                container.appendChild(div);

                div.querySelector('.load-kspace-btn').addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.loadKSpaceFromSnapshot(snap.id);
                });
                div.querySelector('.delete-snapshot-btn').addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.deleteSnapshot(snap.id);
                });
            });
        } catch (error) {
            console.error('加载快照失败:', error);
        }
    }

    async deleteSnapshot(id) {
        if (!confirm('确定要删除这个快照吗？')) return;

        try {
            await fetch(`/api/snapshots/${id}`, { method: 'DELETE' });
            this.loadSnapshots();
        } catch (error) {
            console.error('删除快照失败:', error);
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.mriSim = new MRISimulator();
});
