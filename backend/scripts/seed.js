require('dotenv').config();
const bcrypt = require('bcryptjs');
const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const Tariff = require('../models/Tariff');
const Zone = require('../models/Zone');
const Reading = require('../models/Reading');
const Alert = require('../models/Alert');

function seededNoise(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

async function seedDatabase({ closeConnection = true } = {}) {
  await connectDB();

  console.log('[Seed] Clearing existing collections...');
  await Promise.all([
    User.deleteMany({}),
    Tariff.deleteMany({}),
    Zone.deleteMany({}),
    Reading.deleteMany({}),
    Alert.deleteMany({}),
  ]);

  // Ensure Time-Series collection exists properly
  await Reading.createCollection().catch(() => {});

  // 1. Seed Indian Tiered Tariffs
  const tariffs = await Tariff.insertMany([
    {
      state: 'Karnataka',
      provider: 'BESCOM',
      category: 'Domestic LT-2(a)',
      mode: 'home',
      slabs: [
        { upToUnits: 100, ratePerUnitINR: 4.75 },
        { upToUnits: 200, ratePerUnitINR: 6.75 },
        { upToUnits: 350, ratePerUnitINR: 7.8 },
        { upToUnits: null, ratePerUnitINR: 8.6 },
      ],
      fixedChargeINR: 135,
      pfPenaltyThreshold: 0.9,
      pfPenaltyRatePercent: 2.0,
    },
    {
      state: 'Karnataka',
      provider: 'BESCOM',
      category: 'Institutional LT-3(a)',
      mode: 'institution',
      slabs: [
        { upToUnits: 500, ratePerUnitINR: 7.45 },
        { upToUnits: 1500, ratePerUnitINR: 8.65 },
        { upToUnits: null, ratePerUnitINR: 9.75 },
      ],
      fixedChargeINR: 420,
      pfPenaltyThreshold: 0.9,
      pfPenaltyRatePercent: 3.0,
    },
    {
      state: 'Maharashtra',
      provider: 'MSEDCL',
      category: 'Domestic LT-1',
      mode: 'home',
      slabs: [
        { upToUnits: 100, ratePerUnitINR: 4.41 },
        { upToUnits: 300, ratePerUnitINR: 9.64 },
        { upToUnits: 500, ratePerUnitINR: 12.83 },
        { upToUnits: null, ratePerUnitINR: 14.33 },
      ],
      fixedChargeINR: 128,
      pfPenaltyThreshold: 0.9,
      pfPenaltyRatePercent: 2.5,
    },
  ]);

  const bescomHome = tariffs[0];

  // 2. Seed Demo User
  const passwordHash = await bcrypt.hash('wattwise123', 10);
  const demoUser = await User.create({
    name: 'Aarav Sharma',
    email: 'demo@wattwise.in',
    passwordHash,
    role: 'admin',
    activeMode: 'home',
    monthlyBudgetINR: 2400,
    stateTariffId: bescomHome._id,
  });

  // 3. Seed Zones for both Home and Institution modes
  const homeZones = await Zone.insertMany([
    {
      userId: demoUser._id,
      mode: 'home',
      buildingName: 'Residence Main',
      zoneName: 'Master Bedroom & HVAC',
      zoneType: 'HVAC',
      operatingHours: { start: '00:00', end: '23:59', activeDays: [0, 1, 2, 3, 4, 5, 6] },
      ratedCapacityKW: 3.5,
    },
    {
      userId: demoUser._id,
      mode: 'home',
      buildingName: 'Residence Main',
      zoneName: 'Kitchen & Utility',
      zoneType: 'Appliances',
      operatingHours: { start: '06:00', end: '23:00', activeDays: [0, 1, 2, 3, 4, 5, 6] },
      ratedCapacityKW: 3.0,
    },
    {
      userId: demoUser._id,
      mode: 'home',
      buildingName: 'Residence Main',
      zoneName: 'Living & Home Office',
      zoneType: 'Computing & Lighting',
      operatingHours: { start: '07:00', end: '23:30', activeDays: [0, 1, 2, 3, 4, 5, 6] },
      ratedCapacityKW: 2.0,
    },
  ]);

  const instZones = await Zone.insertMany([
    {
      userId: demoUser._id,
      mode: 'institution',
      buildingName: 'Block A',
      zoneName: 'Computer Lab 1',
      zoneType: 'Lab Workstations',
      operatingHours: { start: '09:00', end: '17:00', activeDays: [1, 2, 3, 4, 5] },
      ratedCapacityKW: 12.0,
    },
    {
      userId: demoUser._id,
      mode: 'institution',
      buildingName: 'Block A',
      zoneName: 'Electronics Lab',
      zoneType: 'Bench Equipment',
      operatingHours: { start: '09:00', end: '17:00', activeDays: [1, 2, 3, 4, 5] },
      ratedCapacityKW: 8.5,
    },
    {
      userId: demoUser._id,
      mode: 'institution',
      buildingName: 'Block A',
      zoneName: 'Central Library',
      zoneType: 'HVAC & Lighting',
      operatingHours: { start: '08:00', end: '20:00', activeDays: [1, 2, 3, 4, 5, 6] },
      ratedCapacityKW: 9.0,
    },
    {
      userId: demoUser._id,
      mode: 'institution',
      buildingName: 'Block A',
      zoneName: 'Seminar Hall',
      zoneType: 'Auditorium HVAC',
      operatingHours: { start: '09:30', end: '16:30', activeDays: [1, 2, 3, 4, 5] },
      ratedCapacityKW: 10.0,
    },
  ]);

  // 4. Generate 30 days of hourly historical Time-Series readings for BOTH modes
  const now = new Date();
  now.setMinutes(0, 0, 0);
  const totalHours = 30 * 24;
  const readings = [];
  const seededAlerts = [];

  for (let h = totalHours; h >= 1; h -= 1) {
    const ts = new Date(now.getTime() - h * 3600 * 1000);
    const hour = ts.getHours();
    const dow = ts.getDay();
    const isWeekend = dow === 0 || dow === 6;
    const dayIndex = Math.floor(h / 24);

    // --- HOME MODE READING ---
    let homePower = 0.22; // fridge + standby
    let homePF = 0.94;
    let isHomeAnomaly = false;

    if (hour >= 6 && hour <= 8) {
      homePower = 1.65 + seededNoise(h * 1.1) * 0.45; // Geyser + breakfast
      homePF = 0.97;
    } else if (hour >= 9 && hour <= 17) {
      homePower = (isWeekend ? 1.15 : 0.62) + seededNoise(h * 1.3) * 0.35;
      homePF = 0.91;
    } else if (hour >= 18 && hour <= 22) {
      homePower = 1.85 + seededNoise(h * 1.7) * 0.65; // AC + lighting + cooking
      homePF = 0.87;
    } else if (hour === 23 || hour === 0) {
      homePower = 0.78 + seededNoise(h * 1.9) * 0.25;
      homePF = 0.89;
    } else {
      // 1 AM - 5 AM baseline
      homePower = 0.16 + seededNoise(h * 2.1) * 0.06;
      homePF = 0.92;
    }

    // Inject historical Home anomalies (night phantom leak & compressor PF drop)
    if ((dayIndex === 2 && hour === 3) || (dayIndex === 6 && hour === 2) || (dayIndex === 11 && hour === 4)) {
      homePower = 1.48; // Geyser left on overnight
      homePF = 0.98;
      isHomeAnomaly = true;
      seededAlerts.push({
        userId: demoUser._id,
        zoneId: homeZones[1]._id,
        mode: 'home',
        timestamp: ts,
        type: 'PHANTOM_NIGHT',
        severity: 'high',
        expected_kWh: 0.18,
        actual_kWh: 1.48,
        estimatedLossINR: 8.78,
        probableCause: '1:00–5:00 AM water geyser thermostat loop drew 1.48 kW vs 0.18 kW baseline.',
        recommendation: 'Enable auto-cutoff timer on Kitchen & Utility geyser circuit after 10 PM.',
        resolved: dayIndex > 5,
      });
    } else if (dayIndex === 1 && hour === 21) {
      homePower = 3.15;
      homePF = 0.81;
      isHomeAnomaly = true;
      seededAlerts.push({
        userId: demoUser._id,
        zoneId: homeZones[0]._id,
        mode: 'home',
        timestamp: ts,
        type: 'LOW_PF',
        severity: 'high',
        expected_kWh: 1.9,
        actual_kWh: 3.15,
        estimatedLossINR: 14.5,
        probableCause: 'Master Bedroom AC compressor reactive surge lowered Power Factor to 0.81.',
        recommendation: 'Service AC start/run capacitor and clean condenser coils.',
        resolved: false,
      });
    }

    const homeVoltage = 229 + (seededNoise(h * 3.1) - 0.5) * 6;
    const homeReactive = homePower * Math.tan(Math.acos(Math.min(0.999, homePF)));
    const homeCurrent = (homePower * 1000) / (homeVoltage * homePF);
    const homeZone = homeZones[hour >= 18 || hour < 6 ? 0 : hour <= 9 ? 1 : 2];

    readings.push({
      timestamp: ts,
      metadata: {
        userId: demoUser._id,
        zoneId: homeZone._id,
        mode: 'home',
      },
      power_kW: Number(homePower.toFixed(3)),
      reactive_kVAR: Number(homeReactive.toFixed(3)),
      voltage_V: Number(homeVoltage.toFixed(1)),
      current_A: Number(homeCurrent.toFixed(2)),
      powerFactor: Number(homePF.toFixed(3)),
      energy_kWh: Number(homePower.toFixed(3)), // 1-hour interval
      isSimulatedAnomaly: isHomeAnomaly,
    });

    // --- INSTITUTION MODE READING (4 Zones in Block A) ---
    for (let zIdx = 0; zIdx < instZones.length; zIdx += 1) {
      const z = instZones[zIdx];
      const isOpen =
        (z.operatingHours.activeDays.includes(dow) &&
          hour >= Number(z.operatingHours.start.split(':')[0]) &&
          hour < Number(z.operatingHours.end.split(':')[0]));

      let zPower = 0.25;
      let zPF = 0.94;
      let zAnomaly = false;

      if (isOpen) {
        const baseLoads = [5.4, 3.6, 4.1, 2.9];
        zPower = baseLoads[zIdx] * (0.78 + seededNoise(h * (zIdx + 2.3)) * 0.42);
        zPF = zIdx === 2 || zIdx === 3 ? 0.88 + seededNoise(h + zIdx) * 0.05 : 0.92 + seededNoise(h + zIdx) * 0.05;
      } else {
        zPower = 0.22 + seededNoise(h * (zIdx + 4.1)) * 0.14; // Security + server standby
        zPF = 0.91;
      }

      // Inject realistic After-Hours Ghost Load & PF Drop in Institution Mode
      if (zIdx === 0 && dayIndex === 1 && hour === 22) {
        zPower = 4.65;
        zPF = 0.91;
        zAnomaly = true;
        seededAlerts.push({
          userId: demoUser._id,
          zoneId: z._id,
          mode: 'institution',
          timestamp: ts,
          type: 'AFTER_HOURS',
          severity: 'critical',
          expected_kWh: 0.3,
          actual_kWh: 4.65,
          estimatedLossINR: 37.6,
          probableCause: 'Computer Lab 1 workstations & rack HVAC left powered ON at 22:00 (outside 09:00–17:00 schedule).',
          recommendation: 'Configure automated Wake-on-LAN shutdown scripts and smart contactor cutoff after 18:00.',
          resolved: false,
        });
      } else if (zIdx === 3 && dayIndex === 3 && hour === 14) {
        zPower = 7.4;
        zPF = 0.79;
        zAnomaly = true;
        seededAlerts.push({
          userId: demoUser._id,
          zoneId: z._id,
          mode: 'institution',
          timestamp: ts,
          type: 'LOW_PF',
          severity: 'high',
          expected_kWh: 3.5,
          actual_kWh: 7.4,
          estimatedLossINR: 68.4,
          probableCause: 'Seminar Hall chiller induction load dropped PF to 0.79, incurring BESCOM LT-3 kVAh penalty.',
          recommendation: 'Switch on 25 kVAR APFC capacitor bank stage for Block A Seminar Hall feeder.',
          resolved: false,
        });
      }

      const zVolt = 231 + (seededNoise(h * (zIdx + 5)) - 0.5) * 7;
      const zReactive = zPower * Math.tan(Math.acos(Math.min(0.999, zPF)));
      const zCurr = (zPower * 1000) / (zVolt * zPF);

      readings.push({
        timestamp: ts,
        metadata: {
          userId: demoUser._id,
          zoneId: z._id,
          mode: 'institution',
        },
        power_kW: Number(zPower.toFixed(3)),
        reactive_kVAR: Number(zReactive.toFixed(3)),
        voltage_V: Number(zVolt.toFixed(1)),
        current_A: Number(zCurr.toFixed(2)),
        powerFactor: Number(zPF.toFixed(3)),
        energy_kWh: Number(zPower.toFixed(3)),
        isSimulatedAnomaly: zAnomaly,
      });
    }
  }

  // Insert in chunks for speed
  const chunkSize = 1000;
  for (let i = 0; i < readings.length; i += chunkSize) {
    await Reading.insertMany(readings.slice(i, i + chunkSize), { ordered: false });
  }

  if (seededAlerts.length > 0) {
    await Alert.insertMany(seededAlerts);
  }

  console.log(
    `[Seed] Done! Seeded ${tariffs.length} tariffs, 1 demo user (demo@wattwise.in / wattwise123), ${
      homeZones.length + instZones.length
    } zones, ${readings.length} time-series readings, and ${seededAlerts.length} alerts.`
  );

  if (closeConnection) {
    await disconnectDB();
  }
  return { demoUser, tariffs, homeZones, instZones };
}

if (require.main === module) {
  seedDatabase({ closeConnection: true })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Seed] Failed:', err);
      process.exit(1);
    });
}

module.exports = { seedDatabase };
