const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(bodyParser.json({ limit: '10mb' }));

const db = new sqlite3.Database('./mri_simulator.db', (err) => {
  if (err) {
    console.error('数据库连接错误:', err.message);
  } else {
    console.log('已连接到SQLite数据库');
    initDatabase();
  }
});

function initDatabase() {
  db.serialize(() => {
    db.run(`
      CREATE TABLE IF NOT EXISTS sequences (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        gradient_x REAL NOT NULL,
        gradient_y REAL NOT NULL,
        gradient_z REAL NOT NULL,
        gradient_nonlinearity REAL DEFAULT 10,
        pulse_sequence TEXT NOT NULL,
        phase_encoding_steps INTEGER NOT NULL,
        readout_points INTEGER NOT NULL,
        te REAL NOT NULL,
        tr REAL NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    db.run("PRAGMA table_info(sequences)", (err, rows) => {
      if (rows && !rows.find(r => r.name === 'gradient_nonlinearity')) {
        db.run("ALTER TABLE sequences ADD COLUMN gradient_nonlinearity REAL DEFAULT 10");
        console.log('已添加 gradient_nonlinearity 列');
      }
    });

    db.run(`
      CREATE TABLE IF NOT EXISTS snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sequence_id INTEGER,
        name TEXT,
        image_data TEXT NOT NULL,
        kspace_data TEXT,
        kspace_raw TEXT,
        resolution REAL,
        artifact_level REAL,
        phase_steps INTEGER,
        readout_points INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (sequence_id) REFERENCES sequences(id)
      )
    `);

    db.run("PRAGMA table_info(snapshots)", (err, rows) => {
      if (rows) {
        if (!rows.find(r => r.name === 'kspace_raw')) {
          db.run("ALTER TABLE snapshots ADD COLUMN kspace_raw TEXT");
        }
        if (!rows.find(r => r.name === 'phase_steps')) {
          db.run("ALTER TABLE snapshots ADD COLUMN phase_steps INTEGER");
        }
        if (!rows.find(r => r.name === 'readout_points')) {
          db.run("ALTER TABLE snapshots ADD COLUMN readout_points INTEGER");
        }
      }
    });

    const defaultSequences = [
      {
        name: '标准自旋回波',
        gradient_x: 20,
        gradient_y: 20,
        gradient_z: 5,
        gradient_nonlinearity: 10,
        pulse_sequence: 'SE',
        phase_encoding_steps: 128,
        readout_points: 128,
        te: 100,
        tr: 2000
      },
      {
        name: '梯度回波快速扫描',
        gradient_x: 30,
        gradient_y: 30,
        gradient_z: 10,
        gradient_nonlinearity: 15,
        pulse_sequence: 'GRE',
        phase_encoding_steps: 64,
        readout_points: 64,
        te: 15,
        tr: 100
      },
      {
        name: '回波平面成像',
        gradient_x: 40,
        gradient_y: 40,
        gradient_z: 15,
        gradient_nonlinearity: 20,
        pulse_sequence: 'EPI',
        phase_encoding_steps: 64,
        readout_points: 64,
        te: 40,
        tr: 3000
      },
      {
        name: '高分辨率扫描(含截断伪影)',
        gradient_x: 25,
        gradient_y: 25,
        gradient_z: 8,
        gradient_nonlinearity: 5,
        pulse_sequence: 'SE',
        phase_encoding_steps: 256,
        readout_points: 256,
        te: 80,
        tr: 3000
      },
      {
        name: '低分辨率快速扫描',
        gradient_x: 20,
        gradient_y: 20,
        gradient_z: 5,
        gradient_nonlinearity: 25,
        pulse_sequence: 'GRE',
        phase_encoding_steps: 32,
        readout_points: 32,
        te: 10,
        tr: 50
      }
    ];

    db.get('SELECT COUNT(*) as count FROM sequences', (err, row) => {
      if (err) {
        console.error(err);
        return;
      }
      if (row.count === 0) {
        const stmt = db.prepare(`
          INSERT INTO sequences (name, gradient_x, gradient_y, gradient_z, gradient_nonlinearity, pulse_sequence, phase_encoding_steps, readout_points, te, tr)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        defaultSequences.forEach(seq => {
          stmt.run(seq.name, seq.gradient_x, seq.gradient_y, seq.gradient_z, seq.gradient_nonlinearity, seq.pulse_sequence,
            seq.phase_encoding_steps, seq.readout_points, seq.te, seq.tr);
        });
        stmt.finalize();
        console.log('已插入默认序列参数');
      }
    });
  });
}

app.get('/api/sequences', (req, res) => {
  db.all('SELECT * FROM sequences ORDER BY created_at DESC', (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json(rows);
  });
});

app.get('/api/sequences/:id', (req, res) => {
  db.get('SELECT * FROM sequences WHERE id = ?', [req.params.id], (err, row) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json(row);
  });
});

app.post('/api/sequences', (req, res) => {
  const { name, gradient_x, gradient_y, gradient_z, gradient_nonlinearity, pulse_sequence, phase_encoding_steps, readout_points, te, tr } = req.body;
  const stmt = db.prepare(`
    INSERT INTO sequences (name, gradient_x, gradient_y, gradient_z, gradient_nonlinearity, pulse_sequence, phase_encoding_steps, readout_points, te, tr)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(name, gradient_x, gradient_y, gradient_z, gradient_nonlinearity || 10, pulse_sequence, phase_encoding_steps, readout_points, te, tr,
    function(err) {
      if (err) {
        res.status(500).json({ error: err.message });
        return;
      }
      res.json({ id: this.lastID, message: '序列保存成功' });
    });
});

app.put('/api/sequences/:id', (req, res) => {
  const { name, gradient_x, gradient_y, gradient_z, gradient_nonlinearity, pulse_sequence, phase_encoding_steps, readout_points, te, tr } = req.body;
  const stmt = db.prepare(`
    UPDATE sequences SET name = ?, gradient_x = ?, gradient_y = ?, gradient_z = ?, gradient_nonlinearity = ?, pulse_sequence = ?, 
    phase_encoding_steps = ?, readout_points = ?, te = ?, tr = ? WHERE id = ?
  `);
  stmt.run(name, gradient_x, gradient_y, gradient_z, gradient_nonlinearity || 10, pulse_sequence, phase_encoding_steps, readout_points, te, tr, req.params.id,
    function(err) {
      if (err) {
        res.status(500).json({ error: err.message });
        return;
      }
      res.json({ message: '序列更新成功' });
    });
});

app.delete('/api/sequences/:id', (req, res) => {
  db.run('DELETE FROM sequences WHERE id = ?', [req.params.id], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ message: '序列删除成功' });
  });
});

app.get('/api/snapshots', (req, res) => {
  db.all('SELECT id, sequence_id, name, resolution, artifact_level, created_at FROM snapshots ORDER BY created_at DESC', (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json(rows);
  });
});

app.get('/api/snapshots/:id', (req, res) => {
  db.get('SELECT * FROM snapshots WHERE id = ?', [req.params.id], (err, row) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json(row);
  });
});

app.post('/api/snapshots', (req, res) => {
  const { sequence_id, name, image_data, kspace_data, kspace_raw, resolution, artifact_level, phase_steps, readout_points } = req.body;
  const stmt = db.prepare(`
    INSERT INTO snapshots (sequence_id, name, image_data, kspace_data, kspace_raw, resolution, artifact_level, phase_steps, readout_points)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(sequence_id || null, name || '快照', image_data, kspace_data || null, kspace_raw || null, resolution || 0, artifact_level || 0, phase_steps || null, readout_points || null,
    function(err) {
      if (err) {
        res.status(500).json({ error: err.message });
        return;
      }
      res.json({ id: this.lastID, message: '快照保存成功' });
    });
});

app.delete('/api/snapshots/:id', (req, res) => {
  db.run('DELETE FROM snapshots WHERE id = ?', [req.params.id], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ message: '快照删除成功' });
  });
});

app.post('/api/optimize-sequence', (req, res) => {
  const {
    targetResolution = 2.0,
    targetSNR = 30,
    maxScanTime = 300,
    constraints = {}
  } = req.body;

  const FOV = 256;
  const minPhaseSteps = Math.ceil(FOV / targetResolution);
  const minReadoutPoints = Math.ceil(FOV / targetResolution);

  let phaseSteps = Math.max(32, Math.min(256, minPhaseSteps));
  let readoutPoints = Math.max(32, Math.min(256, minReadoutPoints));

  const baseTE = 50;
  let TR = Math.max(100, 2000 * (targetSNR / 50));

  let gradientStrength = Math.max(10, Math.min(80, 25 * (targetResolution / 2.0)));

  let scanTime = (phaseSteps * TR) / 1000;
  while (scanTime > maxScanTime && phaseSteps > 32) {
    phaseSteps = Math.max(32, Math.floor(phaseSteps * 0.8));
    scanTime = (phaseSteps * TR) / 1000;
  }

  const estimatedSNR = 50 * Math.sqrt(phaseSteps * readoutPoints) / 128 * Math.exp(-baseTE / 200);

  const nonlinearity = Math.max(5, Math.min(30, 15 * (gradientStrength / 25)));

  const artifacts = {
    gibbs: phaseSteps < 128 ? 'high' : phaseSteps < 192 ? 'medium' : 'low',
    gradient: nonlinearity > 20 ? 'high' : nonlinearity > 10 ? 'medium' : 'low',
    motion: TR < 500 ? 'low' : TR < 1000 ? 'medium' : 'high'
  };

  res.json({
    optimized: true,
    parameters: {
      gradient_x: gradientStrength,
      gradient_y: gradientStrength,
      gradient_z: Math.round(gradientStrength * 0.25),
      gradient_nonlinearity: nonlinearity,
      phase_encoding_steps: phaseSteps,
      readout_points: readoutPoints,
      te: baseTE,
      tr: Math.round(TR)
    },
    metrics: {
      estimated_resolution: (FOV / Math.min(phaseSteps, readoutPoints)).toFixed(2),
      estimated_snr: estimatedSNR.toFixed(1),
      estimated_scan_time: scanTime.toFixed(1),
      fov: FOV
    },
    artifacts,
    recommendations: [
      scanTime > maxScanTime ? '⚠ 扫描时间超过目标，已降低相位编码步数' : null,
      phaseSteps < minPhaseSteps ? '⚠ 分辨率未达目标，受限于扫描时间约束' : null,
      gradientStrength > 50 ? '⚠ 梯度强度较高，注意梯度非线性伪影增加' : null
    ].filter(Boolean)
  });
});

app.post('/api/analyze-artifacts', (req, res) => {
  const params = req.body;

  const phaseSteps = params.phase_encoding_steps || 128;
  const readoutPoints = params.readout_points || 128;
  const gradientX = params.gradient_x || 20;
  const gradientY = params.gradient_y || 20;
  const nonlinearity = params.gradient_nonlinearity || 10;
  const TE = params.te || 100;
  const TR = params.tr || 2000;
  const pulseType = params.pulse_sequence || 'SE';

  const artifactAnalysis = [];
  let totalScore = 0;

  const gibbsLevel = Math.min(10, (1 - Math.min(phaseSteps, readoutPoints) / 256) * 5);
  artifactAnalysis.push({
    type: 'gibbs',
    name: 'Gibbs截断伪影',
    level: gibbsLevel,
    severity: gibbsLevel > 7 ? 'high' : gibbsLevel > 4 ? 'medium' : 'low',
    description: 'k空间采样不足导致的边缘振铃效应',
    cause: phaseSteps < 128 ? '相位编码步数不足' : '采样矩阵较小',
    improvement: '增加采样矩阵至192x192以上可显著减少'
  });
  totalScore += gibbsLevel;

  const gradientLevel = nonlinearity * 0.3 + Math.abs(gradientX - gradientY) / 5;
  artifactAnalysis.push({
    type: 'gradient',
    name: '梯度非线性伪影',
    level: Math.min(10, gradientLevel),
    severity: gradientLevel > 7 ? 'high' : gradientLevel > 4 ? 'medium' : 'low',
    description: '梯度场不均匀导致的图像几何畸变',
    cause: nonlinearity > 15 ? '非线性水平较高' : 'X/Y梯度差异',
    improvement: '使用更高阶匀场线圈或降低梯度强度'
  });
  totalScore += Math.min(10, gradientLevel);

  const t2StarLevel = TE / 50;
  artifactAnalysis.push({
    type: 't2star',
    name: 'T2*衰减伪影',
    level: Math.min(10, t2StarLevel),
    severity: t2StarLevel > 7 ? 'high' : t2StarLevel > 4 ? 'medium' : 'low',
    description: 'T2*信号衰减导致的信号丢失和模糊',
    cause: 'TE=' + TE + 'ms，长TE增加了磁化率效应',
    improvement: pulseType === 'GRE' ? '使用自旋回波(SE)或缩短TE' : '缩短TE时间'
  });
  totalScore += Math.min(10, t2StarLevel);

  const motionLevel = TR / 500;
  artifactAnalysis.push({
    type: 'motion',
    name: '运动伪影',
    level: Math.min(10, motionLevel),
    severity: motionLevel > 7 ? 'high' : motionLevel > 4 ? 'medium' : 'low',
    description: '扫描期间生理运动导致的鬼影',
    cause: 'TR=' + TR + 'ms长TR增加了运动概率',
    improvement: '使用快速序列(如EPI)或增加运动校正'
  });
  totalScore += Math.min(10, motionLevel);

  if (pulseType === 'EPI') {
    artifactAnalysis.push({
      type: 'epi',
      name: 'EPI奈奎斯特伪影',
      level: 6,
      severity: 'medium',
      description: 'EPI序列固有的奈奎斯特鬼影',
      cause: '回波平面成像的相位编码方向畸变',
      improvement: '使用并行成像或双极读出'
    });
    totalScore += 6;
  }

  const overallQuality = Math.max(0, 100 - totalScore * 2);
  const highArtifacts = artifactAnalysis.filter(a => a.severity === 'high');

  res.json({
    overall_quality: overallQuality.toFixed(1),
    total_artifact_score: totalScore.toFixed(1),
    artifacts: artifactAnalysis,
    summary: {
      high_count: artifactAnalysis.filter(a => a.severity === 'high').length,
      medium_count: artifactAnalysis.filter(a => a.severity === 'medium').length,
      low_count: artifactAnalysis.filter(a => a.severity === 'low').length
    },
    primary_concerns: artifactAnalysis
      .filter(a => a.severity === 'high' || a.severity === 'medium')
      .map(a => a.name),
    recommendations: [
      highArtifacts.length > 0 ? '主要问题: ' + highArtifacts[0].improvement : null,
      phaseSteps < 128 ? '建议: 增加采样矩阵提高图像质量' : null,
      nonlinearity > 15 ? '建议: 降低梯度强度减少几何畸变' : null,
      TE > 100 ? '建议: 缩短TE时间减少T2*效应' : null
    ].filter(Boolean)
  });
});

app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => {
  console.log(`服务器运行在 http://localhost:${PORT}`);
});
