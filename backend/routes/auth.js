const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Tariff = require('../models/Tariff');
const Zone = require('../models/Zone');
const { requireAuth, signToken } = require('../middleware/auth');

const router = express.Router();

function sanitizeUser(u) {
  return {
    id: u._id,
    name: u.name,
    email: u.email,
    role: u.role,
    activeMode: u.activeMode,
    monthlyBudgetINR: u.monthlyBudgetINR,
    stateTariffId: u.stateTariffId,
  };
}

router.post('/register', async (req, res) => {
  try {
    const { name, email, password, activeMode = 'home', monthlyBudgetINR } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }
    const existing = await User.findOne({ email: email.toLowerCase().trim() });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const defaultTariff = await Tariff.findOne({ mode: activeMode }) || (await Tariff.findOne());
    const passwordHash = await bcrypt.hash(password, 10);

    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      passwordHash,
      role: 'user',
      activeMode,
      monthlyBudgetINR: monthlyBudgetINR || (activeMode === 'institution' ? 28000 : 2500),
      stateTariffId: defaultTariff ? defaultTariff._id : null,
    });

    // Provision default Home & Institution zones so every account works out of the box
    await Zone.insertMany([
      {
        userId: user._id,
        mode: 'home',
        buildingName: 'Residence Main',
        zoneName: 'Living & HVAC',
        zoneType: 'HVAC',
        operatingHours: { start: '00:00', end: '23:59', activeDays: [0, 1, 2, 3, 4, 5, 6] },
        ratedCapacityKW: 3.5,
      },
      {
        userId: user._id,
        mode: 'home',
        buildingName: 'Residence Main',
        zoneName: 'Kitchen & Utility',
        zoneType: 'Appliances',
        operatingHours: { start: '06:00', end: '23:00', activeDays: [0, 1, 2, 3, 4, 5, 6] },
        ratedCapacityKW: 3.0,
      },
      {
        userId: user._id,
        mode: 'institution',
        buildingName: 'Block A',
        zoneName: 'Computer Lab 1',
        zoneType: 'Lab Workstations',
        operatingHours: { start: '09:00', end: '17:00', activeDays: [1, 2, 3, 4, 5] },
        ratedCapacityKW: 12.0,
      },
      {
        userId: user._id,
        mode: 'institution',
        buildingName: 'Block A',
        zoneName: 'Library',
        zoneType: 'HVAC & Lighting',
        operatingHours: { start: '08:00', end: '20:00', activeDays: [1, 2, 3, 4, 5, 6] },
        ratedCapacityKW: 9.0,
      },
    ]);

    const token = signToken(user._id);
    return res.status(201).json({ token, user: sanitizeUser(user) });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const token = signToken(user._id);
    return res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  return res.json({ user: sanitizeUser(req.user) });
});

router.patch('/me/mode', requireAuth, async (req, res) => {
  try {
    const { activeMode } = req.body;
    if (!['home', 'institution'].includes(activeMode)) {
      return res.status(400).json({ error: 'activeMode must be "home" or "institution"' });
    }

    const matchingTariff = await Tariff.findOne({ mode: activeMode });
    const updates = { activeMode };
    if (matchingTariff) {
      updates.stateTariffId = matchingTariff._id;
    }
    if (activeMode === 'institution' && req.user.monthlyBudgetINR < 10000) {
      updates.monthlyBudgetINR = 28000;
    } else if (activeMode === 'home' && req.user.monthlyBudgetINR > 15000) {
      updates.monthlyBudgetINR = 2400;
    }

    const updated = await User.findByIdAndUpdate(req.user._id, updates, { new: true });
    return res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch('/me/settings', requireAuth, async (req, res) => {
  try {
    const { monthlyBudgetINR, stateTariffId, name } = req.body;
    const updates = {};
    if (monthlyBudgetINR !== undefined) updates.monthlyBudgetINR = Number(monthlyBudgetINR);
    if (stateTariffId !== undefined) updates.stateTariffId = stateTariffId;
    if (name) updates.name = name.trim();

    const updated = await User.findByIdAndUpdate(req.user._id, updates, { new: true });
    return res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
