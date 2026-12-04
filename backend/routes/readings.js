const express = require('express');
const { Readable } = require('stream');
const multer = require('multer');
const csv = require('csv-parser');
const Reading = require('../models/Reading');
const Zone = require('../models/Zone');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function serializeReadingsCsv(readings) {
  const header = 'timestamp,zoneId,mode,power_kW,reactive_kVAR,voltage_V,current_A,powerFactor,energy_kWh';
  const rows = readings.map((r) =>
    [
      new Date(r.timestamp).toISOString(),
      String(r.metadata?.zoneId || ''),
      r.metadata?.mode || 'home',
      r.power_kW,
      r.reactive_kVAR,
      r.voltage_V,
      r.current_A,
      r.powerFactor,
      r.energy_kWh,
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

router.get('/export-csv', requireAuth, async (req, res) => {
  try {
    const mode = req.query.mode || req.user.activeMode || 'home';
    const hours = Math.min(720, Math.max(1, Number(req.query.hours) || 72));
    const since = new Date(Date.now() - hours * 3600 * 1000);

    const readings = await Reading.find({
      'metadata.userId': req.user._id,
      'metadata.mode': mode,
      timestamp: { $gte: since },
    })
      .sort({ timestamp: 1 })
      .limit(2000)
      .lean();

    const csvText = serializeReadingsCsv(readings);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="wattwise_${mode}_readings_${new Date().toISOString().slice(0, 10)}.csv"`
    );
    return res.send(csvText);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/', requireAuth, async (req, res) => {
  try {
    const mode = req.query.mode || req.user.activeMode || 'home';
    const hours = Math.min(720, Math.max(1, Number(req.query.hours) || 48));
    const limit = Math.min(2000, Math.max(10, Number(req.query.limit) || 500));
    const since = new Date(Date.now() - hours * 3600 * 1000);

    const query = {
      'metadata.userId': req.user._id,
      'metadata.mode': mode,
      timestamp: { $gte: since },
    };
    if (req.query.zoneId) {
      query['metadata.zoneId'] = req.query.zoneId;
    }

    const readings = await Reading.find(query).sort({ timestamp: -1 }).limit(limit).lean();
    return res.json({ readings: readings.reverse(), count: readings.length });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/', requireAuth, async (req, res) => {
  try {
    const mode = req.body.mode || req.user.activeMode || 'home';
    let zoneId = req.body.zoneId;
    if (!zoneId) {
      const defaultZone = await Zone.findOne({ userId: req.user._id, mode });
      if (!defaultZone) {
        return res.status(400).json({ error: 'No zone configured for this mode' });
      }
      zoneId = defaultZone._id;
    }

    const powerKW = Number(req.body.power_kW || 0);
    const pf = Number(req.body.powerFactor || 0.94);
    const voltageV = Number(req.body.voltage_V || 230);
    const reactiveKVAR =
      req.body.reactive_kVAR !== undefined
        ? Number(req.body.reactive_kVAR)
        : Number((powerKW * Math.tan(Math.acos(Math.min(0.999, pf)))).toFixed(3));
    const currentA =
      req.body.current_A !== undefined
        ? Number(req.body.current_A)
        : Number(((powerKW * 1000) / (voltageV * Math.max(0.5, pf))).toFixed(2));

    const reading = await Reading.create({
      timestamp: req.body.timestamp ? new Date(req.body.timestamp) : new Date(),
      metadata: {
        userId: req.user._id,
        zoneId,
        mode,
      },
      power_kW: powerKW,
      reactive_kVAR: reactiveKVAR,
      voltage_V: voltageV,
      current_A: currentA,
      powerFactor: pf,
      energy_kWh: req.body.energy_kWh !== undefined ? Number(req.body.energy_kWh) : powerKW,
      isSimulatedAnomaly: Boolean(req.body.isSimulatedAnomaly),
    });

    return res.status(201).json({ reading });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/upload-csv', requireAuth, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'CSV file is required under field "file"' });
    }
    const mode = req.body.mode || req.user.activeMode || 'home';
    let zoneId = req.body.zoneId;
    if (!zoneId) {
      const zone = await Zone.findOne({ userId: req.user._id, mode });
      if (!zone) {
        return res.status(400).json({ error: 'No target zone found for CSV ingestion' });
      }
      zoneId = zone._id;
    }

    const rows = [];
    await new Promise((resolve, reject) => {
      Readable.from(req.file.buffer)
        .pipe(csv({ separator: req.body.separator || ',' }))
        .on('data', (row) => rows.push(row))
        .on('end', resolve)
        .on('error', reject);
    });

    const docs = [];
    for (const row of rows) {
      // Support both WattWise schema & UCI Household Electric Power Consumption columns
      let ts = new Date();
      if (row.timestamp) {
        ts = new Date(row.timestamp);
      } else if (row.Date && row.Time) {
        ts = new Date(`${row.Date} ${row.Time}`);
      }
      if (Number.isNaN(ts.getTime())) {
        ts = new Date();
      }

      const powerKW = parseFloat(row.power_kW ?? row.Global_active_power ?? row.kW ?? 0);
      if (Number.isNaN(powerKW)) continue;

      const voltageV = parseFloat(row.voltage_V ?? row.Voltage ?? 230) || 230;
      const reactiveKVAR = parseFloat(row.reactive_kVAR ?? row.Global_reactive_power ?? powerKW * 0.25) || 0;
      const apparent = Math.sqrt(powerKW * powerKW + reactiveKVAR * reactiveKVAR);
      const derivedPF = apparent > 0 ? Math.min(0.995, Math.max(0.65, powerKW / apparent)) : 0.95;
      const pf = parseFloat(row.powerFactor ?? derivedPF) || 0.94;
      const currentA =
        parseFloat(row.current_A ?? row.Global_intensity ?? ((powerKW * 1000) / (voltageV * pf))) || 0;
      const energyKWh = parseFloat(row.energy_kWh ?? row.kWh ?? powerKW) || powerKW;

      docs.push({
        timestamp: ts,
        metadata: {
          userId: req.user._id,
          zoneId,
          mode,
        },
        power_kW: Number(powerKW.toFixed(3)),
        reactive_kVAR: Number(reactiveKVAR.toFixed(3)),
        voltage_V: Number(voltageV.toFixed(1)),
        current_A: Number(currentA.toFixed(2)),
        powerFactor: Number(pf.toFixed(3)),
        energy_kWh: Number(energyKWh.toFixed(3)),
        isSimulatedAnomaly: false,
      });
    }

    if (docs.length === 0) {
      return res.status(400).json({ error: 'No valid meter rows parsed from CSV' });
    }

    await Reading.insertMany(docs, { ordered: false });
    return res.status(201).json({
      message: `Successfully ingested ${docs.length} time-series readings`,
      insertedCount: docs.length,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.serializeReadingsCsv = serializeReadingsCsv;

module.exports = router;
