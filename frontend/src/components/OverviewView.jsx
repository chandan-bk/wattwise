import React, { useState } from 'react';
import {
  Zap,
  Gauge,
  IndianRupee,
  TrendingUp,
  AlertTriangle,
  Activity,
  Cpu,
  Clock,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';

function EfficiencyGauge({ score = 80 }) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;
  const color = clamped >= 80 ? '#10B981' : clamped >= 60 ? '#F59E0B' : '#EF4444';

  return (
    <div className="relative w-28 h-28 flex items-center justify-center shrink-0">
      <svg className="w-28 h-28 -rotate-90" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={radius} stroke="#1F2937" strokeWidth="9" fill="none" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          className="transition-all duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold font-mono text-white">{clamped}</span>
        <span className="text-[10px] uppercase tracking-wider text-slate-400">Score</span>
      </div>
    </div>
  );
}

export default function OverviewView({ summary, liveTick, liveHistory = [], loading }) {
  const [chartTab, setChartTab] = useState('forecast'); // 'forecast' | 'hourly' | 'live'

  if (loading && !summary) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 animate-pulse">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-28 rounded-xl bg-[#111827] border border-slate-800" />
        ))}
        <div className="md:col-span-4 h-80 rounded-xl bg-[#111827] border border-slate-800" />
      </div>
    );
  }

  const livePower = liveTick?.power_kW ?? summary?.live?.power_kW ?? 0;
  const liveVoltage = liveTick?.voltage_V ?? summary?.live?.voltage_V ?? 230;
  const liveCurrent = liveTick?.current_A ?? summary?.live?.current_A ?? 0;
  const livePF = liveTick?.powerFactor ?? summary?.live?.powerFactor ?? 0.94;
  const pfPenaltyActive = livePF < (summary?.tariff?.pfPenaltyThreshold || 0.9);

  const mtdKWh = summary?.mtdKWh ?? 0;
  const projectedKWh = summary?.projectedMonthKWh ?? 0;
  const projectedBill = summary?.projectedBill?.totalBillINR ?? 0;
  const budgetINR = summary?.monthlyBudgetINR ?? 2500;
  const budgetPct = Math.min(100, Math.round((projectedBill / Math.max(1, budgetINR)) * 100));

  const cliff = summary?.slabCliff || {};
  const slabBreakdown = summary?.projectedBill?.slabBreakdown || [];
  const chartData =
    chartTab === 'forecast'
      ? summary?.loadCurveDaily || []
      : chartTab === 'hourly'
      ? summary?.hourlyCurve24h || []
      : liveHistory;

  return (
    <div className="space-y-6">
      {/* Live PF Warning Banner */}
      {pfPenaltyActive && (
        <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-red-500/10 border border-red-500/40 text-red-200">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
            <div className="text-sm">
              <span className="font-semibold text-red-300">Power Factor Penalty Active (PF {livePF}):</span>{' '}
              Below {summary?.tariff?.pfPenaltyThreshold || 0.9} threshold. Inductive load is triggering kVAh
              surcharges (est. ₹{summary?.projectedBill?.pfPenaltyINR || 0}/mo).
            </div>
          </div>
          <span className="text-xs font-mono px-2.5 py-1 rounded bg-red-500/20 text-red-300 shrink-0">
            FAULT ACTIVE
          </span>
        </div>
      )}

      {/* Row 1: Real-time Electrical Telemetry */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800 hover:border-emerald-500/40 transition">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">Real-Time Load</span>
            <span className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              LIVE
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold font-mono text-white">{livePower.toFixed(2)}</span>
            <span className="text-sm text-emerald-400 font-medium">kW</span>
          </div>
          <p className="mt-2 text-xs text-slate-400 truncate">
            {liveTick?.zoneName ? `Active feeder: ${liveTick.zoneName}` : `Avg daily: ${summary?.avgDailyKWh ?? 0} kWh`}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">Voltage & Current</span>
            <Activity className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="flex items-baseline gap-3">
            <span className="text-2xl font-bold font-mono text-white">{liveVoltage} V</span>
            <span className="text-slate-500">/</span>
            <span className="text-xl font-semibold font-mono text-cyan-400">{liveCurrent} A</span>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Grid nominal 230V ±5% • Reactive {liveTick?.reactive_kVAR ?? summary?.live?.reactive_kVAR ?? 0} kVAR
          </p>
        </div>

        <div
          className={`p-5 rounded-xl bg-[#111827] border transition ${
            pfPenaltyActive ? 'border-red-500/60 bg-red-500/5' : 'border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">Power Factor (PF)</span>
            <Gauge className={`w-4 h-4 ${pfPenaltyActive ? 'text-red-400' : 'text-emerald-400'}`} />
          </div>
          <div className="flex items-baseline gap-2">
            <span className={`text-3xl font-bold font-mono ${pfPenaltyActive ? 'text-red-400' : 'text-white'}`}>
              {livePF.toFixed(3)}
            </span>
            <span
              className={`text-xs px-2 py-0.5 rounded font-medium ${
                pfPenaltyActive
                  ? 'bg-red-500/20 text-red-300'
                  : livePF >= 0.94
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              {pfPenaltyActive ? 'Penalty < 0.90' : livePF >= 0.94 ? 'Optimal' : 'Fair'}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Penalty threshold: {(summary?.tariff?.pfPenaltyThreshold || 0.9).toFixed(2)} ({summary?.tariff?.provider || 'BESCOM'})
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">MTD & Projected Bill</span>
            <IndianRupee className="w-4 h-4 text-amber-400" />
          </div>
          <div className="flex items-baseline justify-between">
            <div>
              <span className="text-2xl font-bold font-mono text-white">₹{projectedBill.toLocaleString('en-IN')}</span>
              <span className="text-xs text-slate-400 ml-1.5">est.</span>
            </div>
            <span className="text-xs font-mono text-cyan-400">{mtdKWh} kWh MTD</span>
          </div>
          <div className="mt-3">
            <div className="flex justify-between text-[11px] text-slate-400 mb-1">
              <span>Budget ₹{budgetINR.toLocaleString('en-IN')}</span>
              <span className={budgetPct > 95 ? 'text-red-400' : 'text-emerald-400'}>{budgetPct}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  budgetPct > 95 ? 'bg-red-500' : budgetPct > 80 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${budgetPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Tariff Slab Cliff Countdown + WattWise Efficiency Score */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 p-5 rounded-xl bg-[#111827] border border-slate-800 flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400 mb-1">
                <TrendingUp className="w-4 h-4" />
                Tariff Slab Cliff Countdown
              </div>
              <h3 className="text-base font-semibold text-white">
                {summary?.tariff?.provider} {summary?.tariff?.category} ({summary?.tariff?.state})
              </h3>
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-400 block">Current Slab Rate</span>
              <span className="text-lg font-bold font-mono text-emerald-400">
                ₹{cliff.currentRateINR ?? summary?.currentBill?.currentMarginalRateINR ?? 6.75}/unit
              </span>
            </div>
          </div>

          {cliff.inTopSlab ? (
            <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-sm text-amber-200">
              Consumption is currently in the highest tariff bracket (₹{cliff.currentRateINR}/unit). Shift discretionary
              heavy loads to minimize total units.
            </div>
          ) : (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm mb-2.5">
                <span className="text-slate-300">
                  <strong className="font-mono text-amber-400">{cliff.unitsRemaining} kWh</strong> remaining before
                  jumping to{' '}
                  <strong className="font-mono text-red-400">₹{cliff.nextRateINR}/unit</strong> (above{' '}
                  {cliff.nextThresholdUnits} units)
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-mono px-2.5 py-1 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  <Clock className="w-3.5 h-3.5" />~{cliff.daysRemaining} days left at current pace
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 via-amber-400 to-red-500 transition-all duration-700"
                  style={{ width: `${cliff.progressPercent || 0}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-slate-500 mt-1.5 font-mono">
                <span>MTD: {mtdKWh} kWh</span>
                <span>Projected Month End: {projectedKWh} kWh</span>
                <span>Cliff: {cliff.nextThresholdUnits} kWh</span>
              </div>
            </div>
          )}

          {slabBreakdown.length > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-800/80 flex flex-wrap items-center gap-2 text-[11px] font-mono">
              <span className="text-slate-400">Projected Slabs:</span>
              {slabBreakdown.map((sb) => (
                <span
                  key={sb.range}
                  className="px-2 py-0.5 rounded bg-[#090D16] border border-slate-800 text-slate-300"
                >
                  {sb.range}u: {sb.units} kWh @ ₹{sb.ratePerUnitINR} ={' '}
                  <strong className="text-emerald-400">₹{sb.costINR}</strong>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800 flex items-center gap-5">
          <EfficiencyGauge score={summary?.efficiencyScore ?? 82} />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white mb-1">WattWise Efficiency Index</h3>
            <p className="text-xs text-slate-400 leading-relaxed mb-3">
              Composite score combining Power Factor health, 1–5 AM night baseline ratio, open anomalies, and budget
              discipline.
            </p>
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                Alerts: {summary?.activeAlertCount ?? 0}
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-mono">
                PF Penalty: ₹{summary?.projectedBill?.pfPenaltyINR ?? 0}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Interactive Actual vs Predicted Load Curve */}
      <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-emerald-400" />
              <h3 className="text-base font-semibold text-white">Actual vs. ML Predicted Load Curve</h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-2">
              <Cpu className="w-3.5 h-3.5 text-cyan-400" />
              Model: {summary?.mlMeta?.modelUsed || 'RandomForestRegressor'} • Confidence:{' '}
              {Math.round((summary?.mlMeta?.confidenceScore || 0.85) * 100)}% •{' '}
              <span className={summary?.mlMeta?.mlServiceOnline ? 'text-emerald-400' : 'text-amber-400'}>
                {summary?.mlMeta?.mlServiceOnline ? 'FastAPI ML Online' : 'Fallback Active'}
              </span>
            </p>
          </div>

          <div className="inline-flex rounded-lg bg-[#090D16] p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => setChartTab('forecast')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
                chartTab === 'forecast' ? 'bg-emerald-500/20 text-emerald-400' : 'text-slate-400 hover:text-white'
              }`}
            >
              10d Actual + 7d ML Forecast
            </button>
            <button
              type="button"
              onClick={() => setChartTab('hourly')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
                chartTab === 'hourly' ? 'bg-cyan-500/20 text-cyan-400' : 'text-slate-400 hover:text-white'
              }`}
            >
              24h Hourly (IST)
            </button>
            <button
              type="button"
              onClick={() => setChartTab('live')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition inline-flex items-center gap-1.5 ${
                chartTab === 'live' ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live 3s Stream ({liveHistory.length})
            </button>
          </div>
        </div>

        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {chartTab === 'forecast' ? (
              <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="actualFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" />
                <XAxis
                  dataKey="date"
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  tickFormatter={(val) => val.slice(5)}
                />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} unit=" kWh" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#090D16',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="confidenceBand"
                  name="ML Confidence Range"
                  stroke="none"
                  fill="#06B6D4"
                  fillOpacity={0.14}
                  connectNulls={false}
                />
                <Area
                  type="monotone"
                  dataKey="actual_kWh"
                  name="Actual kWh"
                  stroke="#10B981"
                  strokeWidth={2.5}
                  fill="url(#actualFill)"
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="predicted_kWh"
                  name="ML Predicted kWh"
                  stroke="#06B6D4"
                  strokeWidth={2.5}
                  strokeDasharray="5 4"
                  dot={{ r: 3, fill: '#06B6D4' }}
                />
              </ComposedChart>
            ) : chartTab === 'hourly' ? (
              <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="hourlyFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#06B6D4" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" />
                <XAxis dataKey="hour" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} unit=" kWh" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#090D16',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="actual_kWh"
                  name="Hourly Energy (kWh)"
                  stroke="#06B6D4"
                  strokeWidth={2.5}
                  fill="url(#hourlyFill)"
                />
                <Line
                  type="monotone"
                  dataKey="avgPowerKW"
                  name="Avg Power (kW)"
                  stroke="#F59E0B"
                  strokeWidth={2}
                  dot={false}
                />
              </ComposedChart>
            ) : (
              <ComposedChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="liveFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" />
                <XAxis dataKey="time" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis yAxisId="left" tick={{ fill: '#94A3B8', fontSize: 11 }} unit=" kW" />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0.7, 1.0]}
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#090D16',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <ReferenceLine
                  yAxisId="right"
                  y={0.9}
                  stroke="#EF4444"
                  strokeDasharray="4 4"
                  label={{ value: 'PF 0.90 Limit', fill: '#EF4444', fontSize: 10, position: 'insideTopRight' }}
                />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="power_kW"
                  name="Live Power (kW)"
                  stroke="#10B981"
                  strokeWidth={2.5}
                  fill="url(#liveFill)"
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="powerFactor"
                  name="Power Factor"
                  stroke="#F59E0B"
                  strokeWidth={2}
                  dot={{ r: 2.5, fill: '#F59E0B' }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
