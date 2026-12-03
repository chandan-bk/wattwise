const express = require('express');
const Tariff = require('../models/Tariff');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const filter = {};
    if (req.query.mode) filter.mode = req.query.mode;
    const tariffs = await Tariff.find(filter).sort({ mode: 1, state: 1 });
    return res.json({ tariffs });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
