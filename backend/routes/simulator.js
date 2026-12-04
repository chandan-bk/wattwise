const express = require('express');
const User = require('../models/User');
const meterSimulator = require('../simulators/meterSimulator');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const isServerless = Boolean(process.env.VERCEL);

router.get('/status', requireAuth, (req, res) => {
  const base = meterSimulator.getStatus();
  return res.json({
    ...base,
    enabled: req.user.simulatorEnabled !== undefined ? req.user.simulatorEnabled : base.enabled,
    faultMode: req.user.simulatorFaultMode || base.faultMode,
  });
});

router.post('/trigger', requireAuth, async (req, res) => {
  try {
    const { action } = req.body; // 'start' | 'stop' | 'toggle' | 'tick'
    if (action === 'start') {
      await User.findByIdAndUpdate(req.user._id, { simulatorEnabled: true });
      const status = isServerless
        ? { enabled: true, intervalMs: meterSimulator.intervalMs, faultMode: req.user.simulatorFaultMode || 'normal' }
        : meterSimulator.start(req.user._id);
      return res.json(status);
    }
    if (action === 'stop') {
      await User.findByIdAndUpdate(req.user._id, { simulatorEnabled: false });
      const status = isServerless
        ? { enabled: false, intervalMs: meterSimulator.intervalMs, faultMode: req.user.simulatorFaultMode || 'normal' }
        : meterSimulator.stop();
      return res.json(status);
    }
    if (action === 'tick') {
      const result = await meterSimulator.tick({
        explicitUserId: req.user._id,
        explicitMode: req.body.mode || req.user.activeMode,
      });
      return res.json({
        status: {
          enabled: req.user.simulatorEnabled !== false,
          intervalMs: meterSimulator.intervalMs,
          faultMode: req.user.simulatorFaultMode || meterSimulator.faultMode,
        },
        ...result,
      });
    }
    const currentlyEnabled = isServerless ? req.user.simulatorEnabled !== false : meterSimulator.enabled;
    const nextEnabled = !currentlyEnabled;
    await User.findByIdAndUpdate(req.user._id, { simulatorEnabled: nextEnabled });
    const next = isServerless
      ? { enabled: nextEnabled, intervalMs: meterSimulator.intervalMs, faultMode: req.user.simulatorFaultMode || 'normal' }
      : nextEnabled
      ? meterSimulator.start(req.user._id)
      : meterSimulator.stop();
    return res.json(next);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/inject-spike', requireAuth, async (req, res) => {
  try {
    const mode = req.body.mode || req.user.activeMode || 'home';
    const result = await meterSimulator.injectSpike(req.user._id, mode);
    return res.json({
      message: 'Injected 4.8+ kW fault/after-hours spike',
      status: meterSimulator.getStatus(),
      ...result,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/inject-pf-drop', requireAuth, async (req, res) => {
  try {
    const mode = req.body.mode || req.user.activeMode || 'home';
    const result = await meterSimulator.injectPfDrop(req.user._id, mode);
    return res.json({
      message: 'Injected Power Factor drop to 0.78 (kVAh penalty triggered)',
      status: meterSimulator.getStatus(),
      ...result,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/reset', requireAuth, async (req, res) => {
  try {
    const mode = req.body.mode || req.user.activeMode || 'home';
    const result = await meterSimulator.reset(req.user._id, mode);
    return res.json({
      message: 'Simulator restored to normal baseline',
      status: meterSimulator.getStatus(),
      ...result,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
