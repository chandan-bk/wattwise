const express = require('express');
const Alert = require('../models/Alert');
const Reading = require('../models/Reading');
const Zone = require('../models/Zone');
const Tariff = require('../models/Tariff');
const mlClient = require('../services/mlClient');
const { requireAuth } = require('../middleware/auth');
const { round2 } = require('../utils/tariffCalculator');

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const mode = req.query.mode || req.user.activeMode || 'home';
    const filter = { userId: req.user._id, mode };
    if (req.query.resolved === 'true') filter.resolved = true;
    if (req.query.resolved === 'false') filter.resolved = false;

    const alerts = await Alert.find(filter)
      .populate('zoneId', 'buildingName zoneName zoneType operatingHours')
      .sort({ resolved: 1, timestamp: -1 })
      .limit(100)
      .lean();

    const totalUnresolvedLossINR = round2(
      alerts.filter((a) => !a.resolved).reduce((sum, a) => sum + (a.estimatedLossINR || 0), 0)
    );

    return res.json({
      alerts,
      summary: {
        total: alerts.length,
        unresolved: alerts.filter((a) => !a.resolved).length,
        totalUnresolvedLossINR,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/scan', requireAuth, async (req, res) => {
  try {
    const mode = req.body.mode || req.query.mode || req.user.activeMode || 'home';
    const since = new Date(Date.now() - 7 * 24 * 3600 * 1000);

    const [readings, zones, tariff] = await Promise.all([
      Reading.find({
        'metadata.userId': req.user._id,
        'metadata.mode': mode,
        timestamp: { $gte: since },
      })
        .sort({ timestamp: 1 })
        .limit(800)
        .lean(),
      Zone.find({ userId: req.user._id, mode }).lean(),
      (req.user.stateTariffId ? Tariff.findById(req.user.stateTariffId) : null) || Tariff.findOne({ mode }),
    ]);

    if (!readings.length) {
      return res.json({ createdCount: 0, anomalies: [], nightBaselineKW: 0, mlServiceOnline: true });
    }

    const zoneMap = new Map(zones.map((z) => [String(z._id), z]));
    const formatted = readings.map((r) => ({
      timestamp: new Date(r.timestamp).toISOString(),
      power_kW: r.power_kW,
      reactive_kVAR: r.reactive_kVAR,
      voltage_V: r.voltage_V,
      current_A: r.current_A,
      powerFactor: r.powerFactor,
      energy_kWh: r.energy_kWh,
      zoneName: zoneMap.get(String(r.metadata.zoneId))?.zoneName || 'Main Meter',
    }));

    const mlResult = await mlClient.detectAnomalies({ readings: formatted, mode });
    const rate = tariff?.slabs?.[1]?.ratePerUnitINR || tariff?.slabs?.[0]?.ratePerUnitINR || 6.75;
    const defaultZoneId = zones[0]?._id;

    let createdCount = 0;
    for (const anom of mlResult.anomalies.slice(0, 8)) {
      const ts = new Date(anom.timestamp);
      const exists = await Alert.findOne({
        userId: req.user._id,
        mode,
        type: anom.type,
        timestamp: {
          $gte: new Date(ts.getTime() - 15 * 60 * 1000),
          $lte: new Date(ts.getTime() + 15 * 60 * 1000),
        },
      });
      if (exists || !defaultZoneId) continue;

      const matchedZone = zones.find((z) => z.zoneName === anom.zoneName);
      await Alert.create({
        userId: req.user._id,
        zoneId: matchedZone ? matchedZone._id : defaultZoneId,
        mode,
        timestamp: ts,
        type: anom.type,
        severity: anom.severity || 'medium',
        expected_kWh: anom.expected_kWh,
        actual_kWh: anom.actual_kWh,
        estimatedLossINR: round2(Math.max(5, (anom.excess_kWh || 0.5) * rate)),
        probableCause: anom.probableCause,
        recommendation: anom.recommendation,
        resolved: false,
      });
      createdCount += 1;
    }

    return res.json({
      createdCount,
      nightBaselineKW: mlResult.nightBaselineKW,
      stats: mlResult.stats,
      anomalies: mlResult.anomalies,
      mlServiceOnline: mlResult.mlServiceOnline,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch('/:id/resolve', requireAuth, async (req, res) => {
  try {
    const resolved = req.body.resolved !== undefined ? Boolean(req.body.resolved) : true;
    const alert = await Alert.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { resolved },
      { new: true }
    ).populate('zoneId', 'buildingName zoneName zoneType');

    if (!alert) {
      return res.status(404).json({ error: 'Alert not found' });
    }
    return res.json({ alert });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
