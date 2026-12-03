const express = require('express');
const mongoose = require('mongoose');
const Zone = require('../models/Zone');
const Reading = require('../models/Reading');
const { requireAuth } = require('../middleware/auth');
const { isOutsideOperatingHours, round2 } = require('../utils/tariffCalculator');

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const mode = req.query.mode || req.user.activeMode || 'home';
    const zones = await Zone.find({ userId: req.user._id, mode }).sort({ buildingName: 1, zoneName: 1 });

    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const monthAgg = await Reading.aggregate([
      {
        $match: {
          'metadata.userId': new mongoose.Types.ObjectId(req.user._id),
          'metadata.mode': mode,
          timestamp: { $gte: startOfMonth },
        },
      },
      {
        $sort: { timestamp: -1 },
      },
      {
        $group: {
          _id: '$metadata.zoneId',
          mtdKWh: { $sum: '$energy_kWh' },
          avgPF: { $avg: '$powerFactor' },
          latestPowerKW: { $first: '$power_kW' },
          latestPF: { $first: '$powerFactor' },
          latestTimestamp: { $first: '$timestamp' },
        },
      },
    ]);

    const statsMap = new Map(monthAgg.map((item) => [String(item._id), item]));
    const now = new Date();

    // Check recent 48h after-hours readings per zone
    const twoDaysAgo = new Date(now.getTime() - 48 * 3600 * 1000);
    const recentReadings = await Reading.find({
      'metadata.userId': req.user._id,
      'metadata.mode': mode,
      timestamp: { $gte: twoDaysAgo },
    })
      .sort({ timestamp: -1 })
      .limit(400)
      .lean();

    const enriched = zones.map((z) => {
      const st = statsMap.get(String(z._id));
      const zoneRecent = recentReadings.filter((r) => String(r.metadata.zoneId) === String(z._id));
      const afterHoursEvents = zoneRecent.filter(
        (r) => isOutsideOperatingHours(new Date(r.timestamp), z.operatingHours) && r.power_kW > 1.2
      );
      const afterHoursKWh = afterHoursEvents.reduce((sum, r) => sum + (r.energy_kWh || 0), 0);
      const isCurrentlyOutside = isOutsideOperatingHours(now, z.operatingHours);
      const latestKW = st ? round2(st.latestPowerKW) : 0;
      const ghostLoadActive = mode === 'institution' && isCurrentlyOutside && latestKW > 1.0;

      return {
        ...z.toObject(),
        metrics: {
          mtdKWh: st ? round2(st.mtdKWh) : 0,
          avgPF: st ? Number(st.avgPF.toFixed(3)) : 0.94,
          latestPowerKW: latestKW,
          latestPF: st ? Number(st.latestPF.toFixed(3)) : 0.94,
          latestTimestamp: st ? st.latestTimestamp : null,
          afterHoursCount48h: afterHoursEvents.length,
          afterHoursKWh48h: round2(afterHoursKWh),
          isCurrentlyOutsideHours: isCurrentlyOutside,
          ghostLoadActive,
        },
      };
    });

    return res.json({ zones: enriched, mode });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/', requireAuth, async (req, res) => {
  try {
    const { mode, buildingName, zoneName, zoneType, operatingHours, ratedCapacityKW } = req.body;
    if (!buildingName || !zoneName || !zoneType) {
      return res.status(400).json({ error: 'buildingName, zoneName, and zoneType are required' });
    }
    const zone = await Zone.create({
      userId: req.user._id,
      mode: mode || req.user.activeMode || 'institution',
      buildingName,
      zoneName,
      zoneType,
      operatingHours: operatingHours || { start: '09:00', end: '17:00', activeDays: [1, 2, 3, 4, 5] },
      ratedCapacityKW: Number(ratedCapacityKW) || 5.0,
    });
    return res.status(201).json({ zone });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch('/:id', requireAuth, async (req, res) => {
  try {
    const allowed = {};
    if (req.body.buildingName) allowed.buildingName = req.body.buildingName;
    if (req.body.zoneName) allowed.zoneName = req.body.zoneName;
    if (req.body.zoneType) allowed.zoneType = req.body.zoneType;
    if (req.body.operatingHours) allowed.operatingHours = req.body.operatingHours;
    if (req.body.ratedCapacityKW !== undefined) allowed.ratedCapacityKW = Number(req.body.ratedCapacityKW);

    const zone = await Zone.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      allowed,
      { new: true }
    );
    if (!zone) {
      return res.status(404).json({ error: 'Zone not found' });
    }
    return res.json({ zone });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const deleted = await Zone.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!deleted) {
      return res.status(404).json({ error: 'Zone not found' });
    }
    return res.json({ deletedId: req.params.id });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
