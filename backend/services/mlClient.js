const axios = require('axios');

const ML_SERVICE_URL = (process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

const http = axios.create({
  baseURL: ML_SERVICE_URL,
  timeout: 15000,
});

async function predictUsage(payload) {
  try {
    const { data } = await http.post('/predict-usage', payload);
    return { ...data, mlServiceOnline: true };
  } catch (err) {
    // Fallback if Python service is temporarily unreachable
    const series = payload.series || [];
    const avgDaily =
      series.length > 0
        ? series.reduce((acc, s) => acc + (Number(s.kWh) || 0), 0) / Math.max(1, series.length)
        : payload.mode === 'institution'
        ? 85
        : 14.5;
    const now = new Date();
    const forecast7Days = Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(now.getTime() + (idx + 1) * 86400 * 1000);
      return {
        date: d.toISOString().slice(0, 10),
        predicted_kWh: Number(avgDaily.toFixed(2)),
        lower_kWh: Number((avgDaily * 0.88).toFixed(2)),
        upper_kWh: Number((avgDaily * 1.12).toFixed(2)),
      };
    });
    const curDay = payload.currentDayOfMonth || now.getDate();
    const daysInMonth = payload.daysInMonth || 30;
    const mtd = payload.mtdKWh || avgDaily * curDay;
    return {
      forecast7Days,
      predictedMonthTotalKWh: Number((mtd + Math.max(0, daysInMonth - curDay) * avgDaily).toFixed(2)),
      avgPredictedDailyKWh: Number(avgDaily.toFixed(2)),
      confidenceScore: 0.75,
      modelUsed: 'node-fallback-trend',
      mlServiceOnline: false,
    };
  }
}

async function detectAnomalies(payload) {
  try {
    const { data } = await http.post('/detect-anomalies', payload);
    return { ...data, mlServiceOnline: true };
  } catch (err) {
    const readings = payload.readings || [];
    const anomalies = [];
    for (const r of readings) {
      if (r.powerFactor < 0.9 && r.power_kW > 0.3) {
        anomalies.push({
          timestamp: r.timestamp,
          type: 'LOW_PF',
          severity: r.powerFactor < 0.82 ? 'high' : 'medium',
          score: 0.85,
          expected_kWh: r.energy_kWh,
          actual_kWh: r.energy_kWh,
          excess_kWh: Number((r.energy_kWh * (0.9 - r.powerFactor)).toFixed(3)),
          powerFactor: r.powerFactor,
          zoneName: r.zoneName,
          probableCause: `Low Power Factor (${r.powerFactor}) detected below 0.90 threshold.`,
          recommendation: 'Inspect inductive loads or engage APFC capacitor bank.',
        });
      }
    }
    return {
      anomalies: anomalies.slice(-15).reverse(),
      nightBaselineKW: 0.18,
      stats: { totalEvaluated: readings.length, anomalyCount: anomalies.length },
      mlServiceOnline: false,
    };
  }
}

async function disaggregateAppliances(payload) {
  try {
    const { data } = await http.post('/disaggregate-appliances', payload);
    return { ...data, mlServiceOnline: true };
  } catch (err) {
    const readings = payload.readings || [];
    const totalKWh = readings.reduce((s, r) => s + (Number(r.energy_kWh) || Number(r.power_kW) || 0), 0);
    const shares =
      payload.mode === 'institution'
        ? [
            { id: 'ac', name: 'Central HVAC / Split ACs', category: 'HVAC', share: 38, pf: 0.82, on: true },
            { id: 'workstations', name: 'Lab Workstations & Servers', category: 'Computing', share: 30, pf: 0.93, on: true },
            { id: 'lighting', name: 'Campus Lighting & Fans', category: 'Lighting', share: 15, pf: 0.96, on: true },
            { id: 'fridge', name: 'Lab Cold Storage', category: 'Cooling', share: 7, pf: 0.86, on: true },
            { id: 'geyser', name: 'Pantry / Heating', category: 'Thermal', share: 5, pf: 0.99, on: false },
            { id: 'standby', name: 'After-Hours Standby', category: 'Baseline', share: 5, pf: 0.89, on: true },
          ]
        : [
            { id: 'ac', name: 'Air Conditioner', category: 'HVAC', share: 36, pf: 0.84, on: true },
            { id: 'geyser', name: 'Water Geyser', category: 'Thermal', share: 22, pf: 0.99, on: false },
            { id: 'workstations', name: 'Home Office & Wi-Fi', category: 'Computing', share: 15, pf: 0.93, on: true },
            { id: 'fridge', name: 'Refrigerator', category: 'Cooling', share: 12, pf: 0.88, on: true },
            { id: 'lighting', name: 'LED & Ceiling Fans', category: 'Lighting', share: 10, pf: 0.95, on: true },
            { id: 'standby', name: 'Standby / Phantom', category: 'Baseline', share: 5, pf: 0.9, on: true },
          ];

    return {
      appliances: shares.map((s) => ({
        id: s.id,
        name: s.name,
        category: s.category,
        estimatedKWh: Number(((totalKWh * s.share) / 100).toFixed(2)),
        sharePercent: s.share,
        avgPowerKW: Number((((totalKWh * s.share) / 100) / Math.max(1, readings.length)).toFixed(2)),
        livePowerKW: s.on ? 0.65 : 0,
        isOn: s.on,
        powerFactorSignature: s.pf,
        confidence: 0.76,
      })),
      totalKWh: Number(totalKWh.toFixed(2)),
      mlServiceOnline: false,
    };
  }
}

module.exports = {
  predictUsage,
  detectAnomalies,
  disaggregateAppliances,
};
