const express = require('express');
const meterSimulator = require('../simulators/meterSimulator');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/status', requireAuth, (req, res) => {
  return res.json(meterSimulator.getStatus());
});

router.post('/trigger', requireAuth, async (req, res) => {
  try {
    const { action } = req.body; // 'start' | 'stop' | 'toggle' | 'tick'
    if (action === 'start') {
      return res.json(meterSimulator.start(req.user._id));
    }
    if (action === 'stop') {
      return res.json(meterSimulator.stop());
    }
    if (action === 'tick') {
      const result = await meterSimulator.tick({
        explicitUserId: req.user._id,
        explicitMode: req.body.mode || req.user.activeMode,
      });
      return res.json({ status: meterSimulator.getStatus(), ...result });
    }
    const next = meterSimulator.enabled
      ? meterSimulator.stop()
      : meterSimulator.start(req.user._id);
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
