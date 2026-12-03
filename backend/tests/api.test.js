const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { connectDB, disconnectDB } = require('../config/db');
const { seedDatabase } = require('../scripts/seed');
const { createApp } = require('../server');
const meterSimulator = require('../simulators/meterSimulator');

let mongod;
let server;
let baseUrl;
let token;

async function apiFetch(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json();
  return { status: res.status, data };
}

test.before(async () => {
  mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri('wattwise_test');
  process.env.MONGODB_URI = uri;
  await connectDB(uri);
  await seedDatabase({ closeConnection: false });

  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  meterSimulator.stop();
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDB();
  if (mongod) {
    await mongod.stop();
  }
});

test('Auth login, summary, NILM, and What-If endpoints work end-to-end', async () => {
  const loginRes = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'demo@wattwise.in', password: 'wattwise123' }),
  });
  assert.equal(loginRes.status, 200);
  assert.ok(loginRes.data.token);
  token = loginRes.data.token;

  const summaryRes = await apiFetch('/api/dashboard/summary?mode=home');
  assert.equal(summaryRes.status, 200);
  assert.ok(summaryRes.data.mtdKWh > 0);
  assert.ok(summaryRes.data.projectedBill.totalBillINR > 0);
  assert.ok(summaryRes.data.slabCliff);
  assert.ok(summaryRes.data.efficiencyScore >= 12 && summaryRes.data.efficiencyScore <= 100);
  assert.ok(summaryRes.data.loadCurveDaily.length >= 10);

  const nilmRes = await apiFetch('/api/dashboard/nilm?mode=home');
  assert.equal(nilmRes.status, 200);
  assert.equal(nilmRes.data.appliances.length, 6);

  const whatIfRes = await apiFetch('/api/dashboard/what-if', {
    method: 'POST',
    body: JSON.stringify({
      mode: 'home',
      acHoursReduced: 2,
      acTempBumpC: 3,
      peakShiftPercent: 20,
      capacitorPFTarget: 0.98,
      solarKW: 3,
    }),
  });
  assert.equal(whatIfRes.status, 200);
  assert.ok(whatIfRes.data.savings.kWhSaved > 0);
  assert.ok(whatIfRes.data.savings.rupeesSaved > 0);
  assert.ok(whatIfRes.data.savings.co2AvoidedKg > 0);
});

test('Mode switch, Institution Zones, Alerts, and Simulator fault injection work', async () => {
  const modeRes = await apiFetch('/api/auth/me/mode', {
    method: 'PATCH',
    body: JSON.stringify({ activeMode: 'institution' }),
  });
  assert.equal(modeRes.status, 200);
  assert.equal(modeRes.data.user.activeMode, 'institution');

  const zonesRes = await apiFetch('/api/zones?mode=institution');
  assert.equal(zonesRes.status, 200);
  assert.ok(zonesRes.data.zones.length >= 4);

  const spikeRes = await apiFetch('/api/simulator/inject-spike', {
    method: 'POST',
    body: JSON.stringify({ mode: 'institution' }),
  });
  assert.equal(spikeRes.status, 200);
  assert.equal(spikeRes.data.status.faultMode, 'spike');
  assert.ok(spikeRes.data.alert);

  const pfRes = await apiFetch('/api/simulator/inject-pf-drop', {
    method: 'POST',
    body: JSON.stringify({ mode: 'institution' }),
  });
  assert.equal(pfRes.status, 200);
  assert.equal(pfRes.data.status.faultMode, 'pf_drop');
  assert.equal(pfRes.data.alert.type, 'LOW_PF');

  const resetRes = await apiFetch('/api/simulator/reset', {
    method: 'POST',
    body: JSON.stringify({ mode: 'institution' }),
  });
  assert.equal(resetRes.status, 200);
  assert.equal(resetRes.data.status.faultMode, 'normal');

  const alertsRes = await apiFetch('/api/alerts?mode=institution&resolved=false');
  assert.equal(alertsRes.status, 200);
  assert.ok(alertsRes.data.alerts.length >= 1);

  const firstId = alertsRes.data.alerts[0]._id;
  const resolveRes = await apiFetch(`/api/alerts/${firstId}/resolve`, {
    method: 'PATCH',
    body: JSON.stringify({ resolved: true }),
  });
  assert.equal(resolveRes.status, 200);
  assert.equal(resolveRes.data.alert.resolved, true);
});
