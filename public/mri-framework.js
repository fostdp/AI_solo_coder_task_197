class ComplexNumber {
    constructor(real = 0, imag = 0) {
        this.real = real;
        this.imag = imag;
    }

    add(other) {
        return new ComplexNumber(
            this.real + other.real,
            this.imag + other.imag
        );
    }

    multiply(other) {
        return new ComplexNumber(
            this.real * other.real - this.imag * other.imag,
            this.real * other.imag + this.imag * other.real
        );
    }

    multiplyScalar(scalar) {
        return new ComplexNumber(
            this.real * scalar,
            this.imag * scalar
        );
    }

    static fromPolar(magnitude, phase) {
        return new ComplexNumber(
            magnitude * Math.cos(phase),
            magnitude * Math.sin(phase)
        );
    }

    magnitude() {
        return Math.sqrt(this.real * this.real + this.imag * this.imag);
    }

    phase() {
        return Math.atan2(this.imag, this.real);
    }

    conjugate() {
        return new ComplexNumber(this.real, -this.imag);
    }

    clone() {
        return new ComplexNumber(this.real, this.imag);
    }

    toJSON() {
        return { r: this.real, i: this.imag };
    }

    static fromJSON(obj) {
        return new ComplexNumber(obj.r || obj.real || 0, obj.i || obj.imag || 0);
    }
}

class KSpace {
    constructor(phaseSteps, readoutPoints) {
        this.phaseSteps = phaseSteps;
        this.readoutPoints = readoutPoints;
        this.data = [];
        this.filled = [];
        this.acquisitionOrder = [];
        
        this.init();
    }

    init() {
        for (let y = 0; y < this.phaseSteps; y++) {
            this.data[y] = [];
            this.filled[y] = [];
            for (let x = 0; x < this.readoutPoints; x++) {
                this.data[y][x] = new ComplexNumber(0, 0);
                this.filled[y][x] = false;
            }
        }
        this.acquisitionOrder = [];
    }

    setValue(phaseLine, readoutPoint, complexValue) {
        if (phaseLine >= 0 && phaseLine < this.phaseSteps &&
            readoutPoint >= 0 && readoutPoint < this.readoutPoints) {
            this.data[phaseLine][readoutPoint] = complexValue.clone();
            this.filled[phaseLine][readoutPoint] = true;
        }
    }

    getValue(phaseLine, readoutPoint) {
        if (phaseLine >= 0 && phaseLine < this.phaseSteps &&
            readoutPoint >= 0 && readoutPoint < this.readoutPoints) {
            return this.data[phaseLine][readoutPoint].clone();
        }
        return new ComplexNumber(0, 0);
    }

    fillLine(phaseLine, values) {
        if (phaseLine >= 0 && phaseLine < this.phaseSteps) {
            for (let x = 0; x < Math.min(values.length, this.readoutPoints); x++) {
                this.data[phaseLine][x] = values[x].clone();
                this.filled[phaseLine][x] = true;
            }
            this.acquisitionOrder.push(phaseLine);
        }
    }

    getLine(phaseLine) {
        if (phaseLine >= 0 && phaseLine < this.phaseSteps) {
            return this.data[phaseLine].map(v => v.clone());
        }
        return [];
    }

    isFilled(phaseLine, readoutPoint) {
        if (phaseLine >= 0 && phaseLine < this.phaseSteps &&
            readoutPoint >= 0 && readoutPoint < this.readoutPoints) {
            return this.filled[phaseLine][readoutPoint];
        }
        return false;
    }

    getFilledPercentage() {
        let filled = 0;
        let total = this.phaseSteps * this.readoutPoints;
        for (let y = 0; y < this.phaseSteps; y++) {
            for (let x = 0; x < this.readoutPoints; x++) {
                if (this.filled[y][x]) filled++;
            }
        }
        return (filled / total) * 100;
    }

    getCenter() {
        return {
            phase: Math.floor(this.phaseSteps / 2),
            readout: Math.floor(this.readoutPoints / 2)
        };
    }

    getMagnitudeMatrix() {
        const matrix = [];
        for (let y = 0; y < this.phaseSteps; y++) {
            matrix[y] = [];
            for (let x = 0; x < this.readoutPoints; x++) {
                matrix[y][x] = this.data[y][x].magnitude();
            }
        }
        return matrix;
    }

    slice(startPhase, endPhase, startReadout, endReadout) {
        const sp = Math.max(0, startPhase);
        const ep = Math.min(this.phaseSteps, endPhase);
        const sr = Math.max(0, startReadout);
        const er = Math.min(this.readoutPoints, endReadout);
        
        const sliced = new KSpace(ep - sp, er - sr);
        for (let y = 0; y < ep - sp; y++) {
            for (let x = 0; x < er - sr; x++) {
                sliced.data[y][x] = this.data[y + sp][x + sr].clone();
                sliced.filled[y][x] = this.filled[y + sp][x + sr];
            }
        }
        return sliced;
    }

    applyFilter(filterFunction) {
        for (let y = 0; y < this.phaseSteps; y++) {
            for (let x = 0; x < this.readoutPoints; x++) {
                const factor = filterFunction(x, y, this.readoutPoints, this.phaseSteps);
                this.data[y][x] = this.data[y][x].multiplyScalar(factor);
            }
        }
    }

    clone() {
        const newKSpace = new KSpace(this.phaseSteps, this.readoutPoints);
        for (let y = 0; y < this.phaseSteps; y++) {
            for (let x = 0; x < this.readoutPoints; x++) {
                newKSpace.data[y][x] = this.data[y][x].clone();
                newKSpace.filled[y][x] = this.filled[y][x];
            }
        }
        newKSpace.acquisitionOrder = [...this.acquisitionOrder];
        return newKSpace;
    }

    toJSON() {
        return {
            phaseSteps: this.phaseSteps,
            readoutPoints: this.readoutPoints,
            data: this.data.map(row => row.map(v => v.toJSON())),
            filled: this.filled,
            acquisitionOrder: this.acquisitionOrder
        };
    }

    static fromJSON(json) {
        const kspace = new KSpace(json.phaseSteps, json.readoutPoints);
        for (let y = 0; y < json.phaseSteps; y++) {
            for (let x = 0; x < json.readoutPoints; x++) {
                kspace.data[y][x] = ComplexNumber.fromJSON(json.data[y][x]);
                kspace.filled[y][x] = json.filled[y][x];
            }
        }
        kspace.acquisitionOrder = json.acquisitionOrder || [];
        return kspace;
    }

    serialize() {
        return JSON.stringify(this.toJSON());
    }

    static deserialize(str) {
        return KSpace.fromJSON(JSON.parse(str));
    }
}

class GradientField {
    constructor(params = {}) {
        this.gx = params.gx || 20;
        this.gy = params.gy || 20;
        this.gz = params.gz || 5;
        this.nonlinearity = params.nonlinearity || 0;
        this.nonlinearityType = params.nonlinearityType || 'radial';
        this.B0 = params.B0 || 1.5;
    }

    setGradients(gx, gy, gz) {
        this.gx = gx;
        this.gy = gy;
        this.gz = gz;
    }

    setNonlinearity(level, type = 'radial') {
        this.nonlinearity = level;
        this.nonlinearityType = type;
    }

    calculateLinearField(x, y, z = 0) {
        const gx_Tm = this.gx / 1000;
        const gy_Tm = this.gy / 1000;
        const gz_Tm = this.gz / 1000;
        return this.B0 + gx_Tm * x + gy_Tm * y + gz_Tm * z;
    }

    calculateNonlinearDistortion(x, y, z = 0) {
        if (this.nonlinearity < 0.01) {
            return { x: x, y: y, z: z };
        }

        const alpha = this.nonlinearity / 100;
        const r = Math.sqrt(x * x + y * y + z * z);
        const normR = r / 100;

        if (this.nonlinearityType === 'radial') {
            const distortion = 1 + alpha * normR * normR;
            return {
                x: x * distortion,
                y: y * distortion,
                z: z * distortion
            };
        } else if (this.nonlinearityType === 'x_weighted') {
            const distortion = 1 + alpha * normR * normR * (x / (r + 0.001));
            return {
                x: x * distortion,
                y: y,
                z: z
            };
        } else if (this.nonlinearityType === 'y_weighted') {
            const distortion = 1 + alpha * normR * normR * (y / (r + 0.001));
            return {
                x: x,
                y: y * distortion,
                z: z
            };
        } else if (this.nonlinearityType === 'eddy_current') {
            const timeDecay = Math.exp(-normR);
            return {
                x: x * (1 + alpha * timeDecay),
                y: y * (1 + alpha * 0.5 * timeDecay),
                z: z
            };
        }

        return { x: x, y: y, z: z };
    }

    calculateField(x, y, z = 0) {
        const distorted = this.calculateNonlinearDistortion(x, y, z);
        return this.calculateLinearField(distorted.x, distorted.y, distorted.z);
    }

    calculateKSpaceTrajectory(kx, ky, posX, posY) {
        const distorted = this.calculateNonlinearDistortion(posX, posY, 0);
        return {
            kx: kx * (distorted.x / (posX + 0.0001)) || kx,
            ky: ky * (distorted.y / (posY + 0.0001)) || ky
        };
    }

    getFieldMap(width, height, centerX = 0, centerY = 0, scale = 1) {
        const fieldMap = [];
        for (let y = 0; y < height; y++) {
            fieldMap[y] = [];
            for (let x = 0; x < width; x++) {
                const px = (x - width / 2) * scale + centerX;
                const py = (y - height / 2) * scale + centerY;
                fieldMap[y][x] = this.calculateField(px, py);
            }
        }
        return fieldMap;
    }

    getGradientStrength() {
        return Math.sqrt(this.gx * this.gx + this.gy * this.gy + this.gz * this.gz);
    }

    getUniformity() {
        const baseUniformity = 100 - Math.abs(this.gx - this.gy) / 2;
        const nonuniformity = this.nonlinearity * 0.8;
        return Math.max(0, baseUniformity - nonuniformity);
    }

    toJSON() {
        return {
            gx: this.gx,
            gy: this.gy,
            gz: this.gz,
            nonlinearity: this.nonlinearity,
            nonlinearityType: this.nonlinearityType,
            B0: this.B0
        };
    }

    static fromJSON(json) {
        return new GradientField(json);
    }
}

class Phantom {
    constructor(size = 128, type = 'shepp_logan') {
        this.size = size;
        this.type = type;
        this.data = [];
        this.generate();
    }

    generate() {
        if (this.type === 'shepp_logan') {
            this.generateSheppLogan();
        } else if (this.type === 'simple') {
            this.generateSimple();
        } else if (this.type === 'resolution') {
            this.generateResolutionPhantom();
        } else {
            this.generateSimple();
        }
    }

    generateSimple() {
        const center = this.size / 2;
        for (let y = 0; y < this.size; y++) {
            this.data[y] = [];
            for (let x = 0; x < this.size; x++) {
                const dx = x - center;
                const dy = y - center;
                const dist = Math.sqrt(dx * dx + dy * dy);
                let value = 0;
                if (dist < 50 * (this.size / 128)) value = 0.8;
                if (dist < 35 * (this.size / 128)) value = 0.5;
                if (dist < 15 * (this.size / 128)) value = 0.9;
                if (Math.abs(dx) < 5 * (this.size / 128) && Math.abs(dy) < 25 * (this.size / 128)) value = 0.2;
                if (Math.abs(dy) < 5 * (this.size / 128) && Math.abs(dx) < 25 * (this.size / 128)) value = 0.2;
                this.data[y][x] = value;
            }
        }
    }

    generateSheppLogan() {
        const ellipses = [
            { a: 0.69, b: 0.92, x0: 0, y0: 0, angle: 0, value: 1.0 },
            { a: 0.6624, b: 0.874, x0: 0, y0: -0.0184, angle: 0, value: -0.8 },
            { a: 0.41, b: 0.16, x0: -0.22, y0: 0.25, angle: 18 * Math.PI / 180, value: -0.2 },
            { a: 0.31, b: 0.11, x0: 0.22, y0: 0.25, angle: -18 * Math.PI / 180, value: -0.2 },
            { a: 0.21, b: 0.25, x0: 0, y0: 0.35, angle: 0, value: 0.1 },
            { a: 0.046, b: 0.046, x0: 0, y0: 0.1, angle: 0, value: 0.1 },
            { a: 0.046, b: 0.046, x0: 0, y0: -0.1, angle: 0, value: 0.1 },
            { a: 0.046, b: 0.023, x0: -0.08, y0: -0.605, angle: 0, value: 0.1 },
            { a: 0.023, b: 0.046, x0: 0, y0: -0.605, angle: 0, value: 0.1 },
            { a: 0.046, b: 0.023, x0: 0.06, y0: -0.605, angle: 0, value: 0.1 }
        ];

        for (let y = 0; y < this.size; y++) {
            this.data[y] = [];
            for (let x = 0; x < this.size; x++) {
                const nx = 2 * (x / this.size - 0.5);
                const ny = 2 * (y / this.size - 0.5);
                let value = 0;
                for (const e of ellipses) {
                    const cosA = Math.cos(e.angle);
                    const sinA = Math.sin(e.angle);
                    const xPrime = (nx - e.x0) * cosA + (ny - e.y0) * sinA;
                    const yPrime = -(nx - e.x0) * sinA + (ny - e.y0) * cosA;
                    const eq = (xPrime / e.a) ** 2 + (yPrime / e.b) ** 2;
                    if (eq <= 1) {
                        value += e.value;
                    }
                }
                this.data[y][x] = Math.max(0, Math.min(1, (value + 1) / 2));
            }
        }
    }

    generateResolutionPhantom() {
        for (let y = 0; y < this.size; y++) {
            this.data[y] = [];
            for (let x = 0; x < this.size; x++) {
                const dx = x - this.size / 2;
                const dy = y - this.size / 2;
                let value = 0.1;
                for (let barWidth = 1; barWidth <= 8; barWidth *= 2) {
                    const barPitch = barWidth * 2;
                    const barX = Math.floor((x + this.size / 4) / barPitch) % 2;
                    const barY = Math.floor((y + this.size / 4) / barPitch) % 2;
                    if (Math.abs(dx) < barWidth * 5 && Math.abs(dy) < barWidth * 5) {
                        value = Math.max(value, barX * 0.5 + barY * 0.3);
                    }
                }
                this.data[y][x] = value;
            }
        }
    }

    getValue(x, y) {
        if (x >= 0 && x < this.size && y >= 0 && y < this.size) {
            return this.data[y][x];
        }
        return 0;
    }

    toArray() {
        return this.data.map(row => [...row]);
    }

    clone() {
        const p = new Phantom(this.size, 'custom');
        p.data = this.toArray();
        return p;
    }
}

class ArtifactSimulator {
    constructor() {
        this.enabledArtifacts = {
            gibbs: true,
            gradientNonlinearity: true,
            eddyCurrent: false,
            motion: false,
            noise: true
        };
        this.noiseLevel = 0.05;
        this.motionAmplitude = 0.5;
    }

    enable(type) {
        this.enabledArtifacts[type] = true;
    }

    disable(type) {
        this.enabledArtifacts[type] = false;
    }

    applyGibbsFilter(kspace, strength = 1.0) {
        if (!this.enabledArtifacts.gibbs) return;
        
        const centerPhase = kspace.phaseSteps / 2;
        const centerReadout = kspace.readoutPoints / 2;
        
        kspace.applyFilter((x, y, nx, ny) => {
            const distPhase = Math.abs(y - centerPhase) / centerPhase;
            const distReadout = Math.abs(x - centerReadout) / centerReadout;
            const dist = Math.sqrt(distPhase * distPhase + distReadout * distReadout);
            return Math.exp(-dist * dist * 2 * strength);
        });
    }

    applyHighFrequencyTruncation(kspace, phantomSize) {
        const kSize = Math.min(kspace.phaseSteps, kspace.readoutPoints);
        if (kSize < phantomSize) {
            const filterFactor = kSize / phantomSize;
            kspace.applyFilter((x, y) => filterFactor);
        }
    }

    applyGradientDistortion(gradientField, phantom, kspace) {
        if (!this.enabledArtifacts.gradientNonlinearity) return;
        
        const centerPhase = kspace.phaseSteps / 2;
        const centerReadout = kspace.readoutPoints / 2;
        const phantomCenter = phantom.size / 2;
        const newData = [];
        
        for (let phaseLine = 0; phaseLine < kspace.phaseSteps; phaseLine++) {
            newData[phaseLine] = [];
            const baseKy = (phaseLine - centerPhase) / kspace.phaseSteps * gradientField.gy * 0.1;
            
            for (let kx = 0; kx < kspace.readoutPoints; kx++) {
                const baseKx = (kx - centerReadout) / kspace.readoutPoints * gradientField.gx * 0.1;
                let signal = new ComplexNumber(0, 0);
                
                for (let py = 0; py < phantom.size; py++) {
                    for (let px = 0; px < phantom.size; px++) {
                        const val = phantom.getValue(px, py);
                        if (val > 0) {
                            const posX = px - phantomCenter;
                            const posY = py - phantomCenter;
                            const { kx: dKx, ky: dKy } = gradientField.calculateKSpaceTrajectory(baseKx, baseKy, posX, posY);
                            const phase = dKx * posX + dKy * posY;
                            const contribution = ComplexNumber.fromPolar(val, phase);
                            signal = signal.add(contribution);
                        }
                    }
                }
                newData[phaseLine][kx] = signal;
            }
        }
        
        for (let y = 0; y < kspace.phaseSteps; y++) {
            for (let x = 0; x < kspace.readoutPoints; x++) {
                kspace.data[y][x] = newData[y][x];
                kspace.filled[y][x] = true;
            }
        }
    }

    applyNoise(kspace, level = null) {
        if (!this.enabledArtifacts.noise) return;
        
        const noiseAmp = (level || this.noiseLevel) * 1000;
        for (let y = 0; y < kspace.phaseSteps; y++) {
            for (let x = 0; x < kspace.readoutPoints; x++) {
                const noise = new ComplexNumber(
                    (Math.random() - 0.5) * noiseAmp,
                    (Math.random() - 0.5) * noiseAmp
                );
                kspace.data[y][x] = kspace.data[y][x].add(noise);
            }
        }
    }

    applyMotion(kspace, amplitude = null) {
        if (!this.enabledArtifacts.motion) return;
        
        const amp = amplitude || this.motionAmplitude;
        const centerPhase = kspace.phaseSteps / 2;
        
        for (let phaseLine = 0; phaseLine < kspace.phaseSteps; phaseLine++) {
            const motionPhase = (phaseLine / kspace.phaseSteps) * Math.PI * 4;
            const shift = Math.sin(motionPhase) * amp;
            
            for (let x = 0; x < kspace.readoutPoints; x++) {
                const phaseShift = shift * (x - kspace.readoutPoints / 2) / kspace.readoutPoints * Math.PI;
                const rotated = ComplexNumber.fromPolar(1, phaseShift);
                kspace.data[phaseLine][x] = kspace.data[phaseLine][x].multiply(rotated);
            }
        }
    }

    calculateArtifactLevel(params) {
        let level = 0;
        
        if (this.enabledArtifacts.gibbs && params.kSpaceSize < params.phantomSize) {
            level += (1 - params.kSpaceSize / params.phantomSize) * 3;
        }
        if (this.enabledArtifacts.gradientNonlinearity) {
            level += (params.gradientNonlinearity / 50) * 4;
        }
        if (this.enabledArtifacts.noise) {
            level += this.noiseLevel * 2;
        }
        if (this.enabledArtifacts.motion) {
            level += this.motionAmplitude * 0.5;
        }
        
        return Math.min(10, level);
    }
}

class ImageReconstructor {
    constructor() {
        this.method = 'idft';
    }

    reconstruct2D(kspace) {
        const size = Math.min(kspace.phaseSteps, kspace.readoutPoints);
        const image = [];
        
        for (let y = 0; y < size; y++) {
            image[y] = [];
            for (let x = 0; x < size; x++) {
                let sum = new ComplexNumber(0, 0);
                
                for (let ky = 0; ky < size; ky++) {
                    for (let kx = 0; kx < size; kx++) {
                        const phase = 2 * Math.PI * (kx * x / size + ky * y / size);
                        const phaseFactor = ComplexNumber.fromPolar(1, phase);
                        sum = sum.add(kspace.data[ky][kx].multiply(phaseFactor));
                    }
                }
                
                image[y][x] = sum.magnitude();
            }
        }
        
        return image;
    }

    reconstructFast(kspace) {
        return this.reconstruct2D(kspace);
    }

    normalizeImage(image) {
        let max = 0;
        for (let y = 0; y < image.length; y++) {
            for (let x = 0; x < image[y].length; x++) {
                if (image[y][x] > max) max = image[y][x];
            }
        }
        
        if (max === 0) return image;
        
        const normalized = [];
        for (let y = 0; y < image.length; y++) {
            normalized[y] = [];
            for (let x = 0; x < image[y].length; x++) {
                normalized[y][x] = Math.pow(image[y][x] / max, 0.5);
            }
        }
        return normalized;
    }

    toCanvasImageData(image, canvasWidth, canvasHeight) {
        const size = image.length;
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = size;
        tempCanvas.height = size;
        const tempCtx = tempCanvas.getContext('2d');
        const imageData = tempCtx.createImageData(size, size);
        
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const idx = (y * size + x) * 4;
                const val = Math.floor(image[y][x] * 255);
                imageData.data[idx] = val;
                imageData.data[idx + 1] = val;
                imageData.data[idx + 2] = Math.min(255, Math.floor(val * 1.2));
                imageData.data[idx + 3] = 255;
            }
        }
        
        return imageData;
    }
}

class MRISequence {
    constructor(params = {}) {
        this.name = params.name || 'Custom Sequence';
        this.gradientField = GradientField.fromJSON(params.gradientField || {});
        this.pulseType = params.pulseType || 'SE';
        this.phaseSteps = params.phaseSteps || 128;
        this.readoutPoints = params.readoutPoints || 128;
        this.TE = params.TE || params.te || 100;
        this.TR = params.TR || params.tr || 2000;
        this.FOV = params.FOV || 256;
    }

    calculateResolution() {
        return this.FOV / Math.min(this.phaseSteps, this.readoutPoints);
    }

    calculateScanTime() {
        return (this.phaseSteps * this.TR) / 1000;
    }

    calculateSNR() {
        const baseSNR = 50;
        const resolutionFactor = Math.sqrt(this.phaseSteps * this.readoutPoints) / 128;
        const teFactor = Math.exp(-this.TE / 200);
        return baseSNR * resolutionFactor * teFactor;
    }

    toJSON() {
        return {
            name: this.name,
            gradientField: this.gradientField.toJSON(),
            pulseType: this.pulseType,
            phaseSteps: this.phaseSteps,
            readoutPoints: this.readoutPoints,
            TE: this.TE,
            TR: this.TR,
            FOV: this.FOV
        };
    }

    toAPIFormat() {
        return {
            name: this.name,
            gradient_x: this.gradientField.gx,
            gradient_y: this.gradientField.gy,
            gradient_z: this.gradientField.gz,
            gradient_nonlinearity: this.gradientField.nonlinearity,
            pulse_sequence: this.pulseType,
            phase_encoding_steps: this.phaseSteps,
            readout_points: this.readoutPoints,
            te: this.TE,
            tr: this.TR
        };
    }

    static fromAPIFormat(data) {
        return new MRISequence({
            name: data.name,
            gradientField: {
                gx: data.gradient_x,
                gy: data.gradient_y,
                gz: data.gradient_z,
                nonlinearity: data.gradient_nonlinearity || 0
            },
            pulseType: data.pulse_sequence,
            phaseSteps: data.phase_encoding_steps,
            readoutPoints: data.readout_points,
            TE: data.te,
            TR: data.tr
        });
    }
}

class MRIAccelerator {
    static fillKSpaceLine(sequence, phantom, phaseLine) {
        const kspace = new KSpace(sequence.phaseSteps, sequence.readoutPoints);
        const centerPhase = sequence.phaseSteps / 2;
        const centerReadout = sequence.readoutPoints / 2;
        const phantomCenter = phantom.size / 2;
        const baseKy = (phaseLine - centerPhase) / sequence.phaseSteps * sequence.gradientField.gy * 0.1;
        const line = [];
        
        for (let kxIdx = 0; kxIdx < sequence.readoutPoints; kxIdx++) {
            const baseKx = (kxIdx - centerReadout) / sequence.readoutPoints * sequence.gradientField.gx * 0.1;
            let signal = new ComplexNumber(0, 0);
            
            for (let py = 0; py < phantom.size; py++) {
                for (let px = 0; px < phantom.size; px++) {
                    const val = phantom.getValue(px, py);
                    if (val > 0) {
                        const posX = px - phantomCenter;
                        const posY = py - phantomCenter;
                        const { kx: dKx, ky: dKy } = sequence.gradientField.calculateKSpaceTrajectory(baseKx, baseKy, posX, posY);
                        const phase = dKx * posX + dKy * posY;
                        signal = signal.add(ComplexNumber.fromPolar(val, phase));
                    }
                }
            }
            line.push(signal);
        }
        
        return line;
    }

    static simulateFullScan(sequence, phantom, artifactSimulator = null) {
        const kspace = new KSpace(sequence.phaseSteps, sequence.readoutPoints);
        const centerPhase = sequence.phaseSteps / 2;
        const centerReadout = sequence.readoutPoints / 2;
        const phantomCenter = phantom.size / 2;
        
        for (let phaseLine = 0; phaseLine < sequence.phaseSteps; phaseLine++) {
            const baseKy = (phaseLine - centerPhase) / sequence.phaseSteps * sequence.gradientField.gy * 0.1;
            const gibbsFactor = Math.exp(-Math.abs(phaseLine - centerPhase) / centerPhase * Math.abs(phaseLine - centerPhase) / centerPhase * 2);
            const line = [];
            
            for (let kxIdx = 0; kxIdx < sequence.readoutPoints; kxIdx++) {
                const baseKx = (kxIdx - centerReadout) / sequence.readoutPoints * sequence.gradientField.gx * 0.1;
                let signal = new ComplexNumber(0, 0);
                
                for (let py = 0; py < phantom.size; py++) {
                    for (let px = 0; px < phantom.size; px++) {
                        const val = phantom.getValue(px, py);
                        if (val > 0) {
                            const posX = px - phantomCenter;
                            const posY = py - phantomCenter;
                            const { kx: dKx, ky: dKy } = sequence.gradientField.calculateKSpaceTrajectory(baseKx, baseKy, posX, posY);
                            const phase = dKx * posX + dKy * posY;
                            signal = signal.add(ComplexNumber.fromPolar(val * gibbsFactor, phase));
                        }
                    }
                }
                
                const kSize = Math.min(sequence.phaseSteps, sequence.readoutPoints);
                if (kSize < phantom.size) {
                    const highFreqFilter = kSize / phantom.size;
                    signal = signal.multiplyScalar(highFreqFilter);
                }
                
                line.push(signal);
            }
            
            kspace.fillLine(phaseLine, line);
        }
        
        if (artifactSimulator) {
            artifactSimulator.applyNoise(kspace, 0.05);
        }
        
        return kspace;
    }
}

if (typeof window !== 'undefined') {
    window.MRIFramework = {
        ComplexNumber,
        KSpace,
        GradientField,
        Phantom,
        ArtifactSimulator,
        ImageReconstructor,
        MRISequence,
        MRIAccelerator
    };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        ComplexNumber,
        KSpace,
        GradientField,
        Phantom,
        ArtifactSimulator,
        ImageReconstructor,
        MRISequence,
        MRIAccelerator
    };
}
