const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const {
  calculateBillINR,
  calculateSlabCliff,
  calculateEfficiencyScore,
  isOutsideOperatingHours,
} = require('../utils/tariffCalculator');
const { createApp } = require('../server');
const meterSimulator = require('../simulators/meterSimulator');
const readingsRouter = require('../routes/readings');

const BESCOM_DOMESTIC = {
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
};

test('Tariff calculator computes progressive Indian slabs and PF penalty accurately', () => {
  const normal = calculateBillINR(250, BESCOM_DOMESTIC, 0.95);
  // 100*4.75 + 100*6.75 + 50*7.8 = 475 + 675 + 390 = 1540 energy + 135 fixed = 1675
  assert.equal(normal.energyChargeINR, 1540);
  assert.equal(normal.fixedChargeINR, 135);
  assert.equal(normal.pfPenaltyINR, 0);
  assert.equal(normal.totalBillINR, 1675);
  assert.equal(normal.currentMarginalRateINR, 7.8);

  const lowPF = calculateBillINR(250, BESCOM_DOMESTIC, 0.78);
  assert.ok(lowPF.pfPenaltyINR > 0);
  assert.ok(lowPF.totalBillINR > normal.totalBillINR);
});

test('Slab cliff countdown predicts remaining units and days before next rate jump', () => {
  const cliff = calculateSlabCliff(170, 15, BESCOM_DOMESTIC);
  assert.equal(cliff.inTopSlab, false);
  assert.equal(cliff.currentRateINR, 6.75);
  assert.equal(cliff.nextRateINR, 7.8);
  assert.equal(cliff.nextThresholdUnits, 200);
  assert.equal(cliff.unitsRemaining, 30);
  assert.equal(cliff.daysRemaining, 2);

  const top = calculateSlabCliff(420, 15, BESCOM_DOMESTIC);
  assert.equal(top.inTopSlab, true);
});

test('Efficiency score and institutional operating-hours detector behave accurately', () => {
  const healthy = calculateEfficiencyScore({
    avgPF: 0.96,
    nightBaselineRatio: 0.14,
    activeAlertCount: 0,
    projectedBillINR: 1800,
    monthlyBudgetINR: 2400,
  });
  const degraded = calculateEfficiencyScore({
    avgPF: 0.78,
    nightBaselineRatio: 0.45,
    activeAlertCount: 3,
    projectedBillINR: 3200,
    monthlyBudgetINR: 2400,
  });
  assert.ok(healthy >= 90);
  assert.ok(degraded < 60);

  const hours = { start: '09:00', end: '17:00', activeDays: [1, 2, 3, 4, 5] };
  const wednesday11am = new Date(2026, 11, 2, 11, 0, 0); // Wed
  const wednesday10pm = new Date(2026, 11, 2, 22, 0, 0); // Wed night
  const sunday11am = new Date(2026, 11, 6, 11, 0, 0); // Sun
  assert.equal(isOutsideOperatingHours(wednesday11am, hours), false);
  assert.equal(isOutsideOperatingHours(wednesday10pm, hours), true);
  assert.equal(isOutsideOperatingHours(sunday11am, hours), true);
});

test('Express app health endpoint and auth guard respond properly', async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, 'ok');
    assert.equal(healthJson.service, 'wattwise-backend');

    const protectedRes = await fetch(`http://127.0.0.1:${port}/api/dashboard/summary`);
    assert.equal(protectedRes.status, 401);

    const sim = meterSimulator.computeBaselineReading(
      'institution',
      { operatingHours: { start: '09:00', end: '17:00', activeDays: [1, 2, 3, 4, 5] }, ratedCapacityKW: 10 },
      new Date(2026, 11, 2, 11, 0, 0)
    );
    assert.ok(sim.power_kW > 0);
    assert.ok(sim.voltage_V >= 220 && sim.voltage_V <= 240);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('CSV serializer produces valid downloadable header and telemetry rows', () => {
  const csvOut = readingsRouter.serializeReadingsCsv([
    {
      timestamp: '2026-12-04T04:30:00.000Z',
      metadata: { zoneId: '65f000000000000000000001', mode: 'home' },
      power_kW: 1.45,
      reactive_kVAR: 0.42,
      voltage_V: 230.5,
      current_A: 6.72,
      powerFactor: 0.94,
      energy_kWh: 1.45,
    },
  ]);
  const lines = csvOut.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('timestamp,zoneId,mode,power_kW'));
  assert.ok(lines[1].includes('2026-12-04T04:30:00.000Z,65f000000000000000000001,home,1.45'));
});
