const User = require('../models/User');
const Zone = require('../models/Zone');
const Tariff = require('../models/Tariff');
const Reading = require('../models/Reading');
const Alert = require('../models/Alert');
const { isOutsideOperatingHours, round2 } = require('../utils/tariffCalculator');

class MeterSimulator {
  constructor() {
    this.io = null;
    this.timer = null;
    this.enabled = false;
    this.intervalMs = Number(process.env.SIMULATOR_INTERVAL_MS || 3000);
    this.faultMode = 'normal'; // 'normal' | 'spike' | 'pf_drop'
    this.lastAlertAt = {};
    this.activeUserId = null;
  }

  init(io) {
    this.io = io;
    if (process.env.SIMULATOR_AUTO_START !== 'false') {
      this.start();
    }
  }

  getStatus() {
    return {
      enabled: this.enabled,
      intervalMs: this.intervalMs,
      faultMode: this.faultMode,
    };
  }

  start(userId = null) {
    if (userId) this.activeUserId = userId;
    if (this.timer) clearInterval(this.timer);
    this.enabled = true;
    this.timer = setInterval(() => {
      this.tick().catch((err) => console.error('[Simulator] Tick error:', err.message));
    }, this.intervalMs);
    this.broadcastStatus();
    return this.getStatus();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.enabled = false;
    this.broadcastStatus();
    return this.getStatus();
  }

  broadcastStatus() {
    if (this.io) {
      this.io.emit('simulator:status', this.getStatus());
    }
  }

  async resolveTargetContext(explicitUserId = null, explicitMode = null) {
    let user = null;
    if (explicitUserId) {
      user = await User.findById(explicitUserId);
    } else if (this.activeUserId) {
      user = await User.findById(this.activeUserId);
    }
    if (!user) {
      user = await User.findOne({ email: 'demo@wattwise.in' }) || (await User.findOne());
    }
    if (!user) return null;

    const mode = explicitMode || user.activeMode || 'home';
    const zones = await Zone.find({ userId: user._id, mode });
    if (!zones.length) return null;

    const tariff =
      (user.stateTariffId ? await Tariff.findById(user.stateTariffId) : null) ||
      (await Tariff.findOne({ mode })) ||
      (await Tariff.findOne());

    return { user, mode, zones, tariff };
  }

  computeBaselineReading(mode, zone, now) {
    const hour = now.getHours();
    const jitter = (Math.random() - 0.5) * 0.14;
    let powerKW = 0.3;
    let pf = 0.94;

    if (mode === 'home') {
      if (hour >= 6 && hour <= 8) {
        powerKW = 1.65 + jitter * 1.4;
        pf = 0.96;
      } else if (hour >= 9 && hour <= 17) {
        powerKW = 0.72 + jitter;
        pf = 0.92;
      } else if (hour >= 18 && hour <= 22) {
        powerKW = 1.95 + jitter * 1.8;
        pf = 0.89;
      } else if (hour >= 1 && hour < 5) {
        powerKW = 0.18 + Math.abs(jitter) * 0.4;
        pf = 0.93;
      } else {
        powerKW = 0.65 + jitter;
        pf = 0.91;
      }
    } else {
      const outside = isOutsideOperatingHours(now, zone.operatingHours);
      if (outside) {
        powerKW = 0.28 + Math.abs(jitter) * 0.6;
        pf = 0.92;
      } else {
        const cap = zone.ratedCapacityKW || 8;
        powerKW = cap * (0.42 + Math.random() * 0.22);
        pf = 0.91 + (Math.random() - 0.3) * 0.05;
      }
    }

    let isAnomaly = false;
    if (this.faultMode === 'spike') {
      powerKW = mode === 'home' ? 4.82 + Math.random() * 0.3 : 9.4 + Math.random() * 0.6;
      pf = 0.95;
      isAnomaly = true;
    } else if (this.faultMode === 'pf_drop') {
      powerKW = mode === 'home' ? 2.65 + Math.random() * 0.2 : 7.8 + Math.random() * 0.5;
      pf = 0.78;
      isAnomaly = true;
    }

    powerKW = Math.max(0.08, Number(powerKW.toFixed(3)));
    pf = Math.min(0.995, Math.max(0.65, Number(pf.toFixed(3))));
    const voltageV = Number((230 + (Math.random() - 0.5) * 5).toFixed(1));
    const reactiveKVAR = Number((powerKW * Math.tan(Math.acos(pf))).toFixed(3));
    const currentA = Number(((powerKW * 1000) / (voltageV * pf)).toFixed(2));
    // Energy accumulated in this simulator tick (scaled cleanly for demo responsiveness)
    const energyKWh = Number((powerKW * (this.intervalMs / 3600000)).toFixed(5));

    return {
      power_kW: powerKW,
      reactive_kVAR: reactiveKVAR,
      voltage_V: voltageV,
      current_A: currentA,
      powerFactor: pf,
      energy_kWh: energyKWh,
      isSimulatedAnomaly: isAnomaly,
    };
  }

  async checkAndEmitAlerts({ user, zone, mode, tariff, metrics, now, forceAlert = false }) {
    const rate = tariff?.slabs?.[1]?.ratePerUnitINR || tariff?.slabs?.[0]?.ratePerUnitINR || 6.75;
    const pfThreshold = tariff?.pfPenaltyThreshold || 0.9;
    const hour = now.getHours();

    let candidate = null;
    if (metrics.powerFactor < pfThreshold) {
      candidate = {
        type: 'LOW_PF',
        severity: metrics.powerFactor < 0.82 ? 'critical' : 'high',
        expected_kWh: round2(metrics.power_kW * 0.85),
        actual_kWh: round2(metrics.power_kW),
        estimatedLossINR: round2(metrics.power_kW * rate * 0.28 * 8),
        probableCause: `${zone.zoneName}: Power Factor dropped to ${metrics.powerFactor} (below ${pfThreshold} threshold), triggering kVAh billing penalty.`,
        recommendation: 'Engage APFC capacitor bank stage or inspect inductive HVAC compressor motors.',
      };
    } else if (this.faultMode === 'spike' || metrics.power_kW > (mode === 'home' ? 3.8 : zone.ratedCapacityKW * 0.85)) {
      const outside = mode === 'institution' && isOutsideOperatingHours(now, zone.operatingHours);
      const isNight = hour >= 1 && hour < 5;
      candidate = {
        type: outside ? 'AFTER_HOURS' : isNight ? 'PHANTOM_NIGHT' : 'SPIKE',
        severity: 'critical',
        expected_kWh: mode === 'home' ? 0.85 : 1.2,
        actual_kWh: round2(metrics.power_kW),
        estimatedLossINR: round2((metrics.power_kW - 0.9) * rate * 4),
        probableCause: outside
          ? `${zone.zoneName} drew ${metrics.power_kW} kW outside scheduled operating hours (${zone.operatingHours.start}–${zone.operatingHours.end}).`
          : `Sudden ${metrics.power_kW} kW fault/geyser spike detected in ${zone.zoneName}.`,
        recommendation: outside
          ? `Trigger remote relay cutoff for ${zone.zoneName} and verify lab shutdown checklist.`
          : 'Inspect geyser thermostat / high-wattage resistive circuit immediately.',
      };
    }

    if (!candidate) return null;

    const dedupeKey = `${user._id}:${mode}:${candidate.type}`;
    const lastTs = this.lastAlertAt[dedupeKey] || 0;
    if (!forceAlert && Date.now() - lastTs < 25000) {
      return null;
    }
    this.lastAlertAt[dedupeKey] = Date.now();

    const alert = await Alert.create({
      userId: user._id,
      zoneId: zone._id,
      mode,
      timestamp: now,
      ...candidate,
      resolved: false,
    });

    const populated = await Alert.findById(alert._id).populate('zoneId', 'buildingName zoneName zoneType');
    if (this.io) {
      this.io.emit('alert:new', populated);
    }
    return populated;
  }

  async tick({ explicitUserId = null, explicitMode = null, forceAlert = false } = {}) {
    const ctx = await this.resolveTargetContext(explicitUserId, explicitMode);
    if (!ctx) return null;

    const { user, mode, zones, tariff } = ctx;
    if (user.simulatorFaultMode) {
      this.faultMode = user.simulatorFaultMode;
    }
    const now = new Date();
    const zone = zones[Math.floor(Math.random() * zones.length)];
    const metrics = this.computeBaselineReading(mode, zone, now);

    const reading = await Reading.create({
      timestamp: now,
      metadata: {
        userId: user._id,
        zoneId: zone._id,
        mode,
      },
      ...metrics,
    });

    const alert = await this.checkAndEmitAlerts({ user, zone, mode, tariff, metrics, now, forceAlert });

    const packet = {
      _id: reading._id,
      timestamp: reading.timestamp,
      mode,
      zoneId: zone._id,
      zoneName: zone.zoneName,
      buildingName: zone.buildingName,
      ...metrics,
      faultMode: this.faultMode,
    };

    if (this.io) {
      this.io.emit('meter:tick', packet);
    }

    return { reading: packet, alert };
  }

  async injectSpike(userId, mode) {
    this.faultMode = 'spike';
    if (userId) await User.findByIdAndUpdate(userId, { simulatorFaultMode: 'spike' }).catch(() => {});
    this.broadcastStatus();
    return this.tick({ explicitUserId: userId, explicitMode: mode, forceAlert: true });
  }

  async injectPfDrop(userId, mode) {
    this.faultMode = 'pf_drop';
    if (userId) await User.findByIdAndUpdate(userId, { simulatorFaultMode: 'pf_drop' }).catch(() => {});
    this.broadcastStatus();
    return this.tick({ explicitUserId: userId, explicitMode: mode, forceAlert: true });
  }

  async reset(userId, mode) {
    this.faultMode = 'normal';
    if (userId) await User.findByIdAndUpdate(userId, { simulatorFaultMode: 'normal' }).catch(() => {});
    this.broadcastStatus();
    return this.tick({ explicitUserId: userId, explicitMode: mode, forceAlert: false });
  }
}

module.exports = new MeterSimulator();
