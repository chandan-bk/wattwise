import React, { useState, useEffect } from 'react';
import {
  Sliders,
  FileDown,
  Leaf,
  IndianRupee,
  Zap,
  Sun,
  RotateCcw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { dashboardApi } from '../services/api';
import { exportEnergyAuditPDF } from '../services/pdfReport';

const DEFAULT_PARAMS = {
  acHoursReduced: 2,
  acTempBumpC: 3, // 21°C -> 24°C
  peakShiftPercent: 20,
  capacitorPFTarget: 0.98,
  solarKW: 3,
};

export default function WhatIfView({ user, mode, summary, nilm, alerts }) {
  const [params, setParams] = useState(DEFAULT_PARAMS);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await dashboardApi.whatIf({ ...params, mode });
        if (active) setResult(data);
      } catch (err) {
        console.error('What-If calculation failed:', err);
      } finally {
        if (active) setLoading(false);
      }
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [params, mode]);

  const compareData = result
    ? [
        { name: 'Baseline Bill', amount: result.baseline.monthlyBillINR, color: '#64748B' },
        { name: 'Optimized Bill', amount: result.optimized.monthlyBillINR, color: '#10B981' },
      ]
    : [];

  const handleExportPdf = () => {
    exportEnergyAuditPDF({
      user,
      mode,
      summary,
      nilm,
      alerts,
      whatIf: result,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">What-If Simulator & Energy Audit Reports</h2>
          <p className="text-xs text-slate-400 mt-1">
            Interactive decarbonization & tariff optimization sandbox wired to your real {mode.toUpperCase()} MongoDB
            baseline (0.82 kg CO₂/kWh Indian grid factor)
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setParams(DEFAULT_PARAMS)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#111827] border border-slate-700 hover:border-slate-500 text-xs font-medium text-slate-300"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Preset Scenario
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#090D16] font-semibold text-xs transition shadow-lg shadow-emerald-500/20"
          >
            <FileDown className="w-4 h-4" />
            Export Energy Audit PDF
          </button>
        </div>
      </div>

      {/* Top Impact Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-xl bg-[#111827] border border-emerald-500/30">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-slate-400">Monthly Bill Savings</span>
            <IndianRupee className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-3xl font-bold font-mono text-emerald-400">
            ₹{(result?.savings?.rupeesSaved ?? 0).toLocaleString('en-IN')}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            ₹{(result?.savings?.annualizedSavingsINR ?? 0).toLocaleString('en-IN')} projected/year
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#111827] border border-cyan-500/30">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-slate-400">Monthly Energy Saved</span>
            <Zap className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-3xl font-bold font-mono text-cyan-400">
            {result?.savings?.kWhSaved ?? 0} kWh
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            New projected total: {result?.optimized?.monthlyKWh ?? 0} kWh/mo
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-slate-400">CO₂ Emissions Avoided</span>
            <Leaf className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-3xl font-bold font-mono text-white">
            {result?.savings?.co2AvoidedKg ?? 0} kg
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            Calculated at 0.82 kg CO₂/kWh CEA India baseline
          </p>
        </div>
      </div>

      {/* Sliders + Comparison Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 p-6 rounded-xl bg-[#111827] border border-slate-800 space-y-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white mb-2">
            <Sliders className="w-4 h-4 text-emerald-400" />
            <span>Interactive Optimization Levers</span>
            {loading && <span className="text-[11px] font-mono text-cyan-400 ml-auto">Recalculating...</span>}
          </div>

          {/* Slider 1 */}
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-slate-300">Reduce AC Runtime Hours / Day</span>
              <span className="font-mono text-emerald-400 font-semibold">{params.acHoursReduced} hrs/day</span>
            </div>
            <input
              type="range"
              min="0"
              max="6"
              step="0.5"
              value={params.acHoursReduced}
              onChange={(e) => setParams({ ...params, acHoursReduced: Number(e.target.value) })}
              className="w-full watt-slider"
            />
          </div>

          {/* Slider 2 */}
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-slate-300">Raise AC Thermostat Setpoint (21°C → {21 + params.acTempBumpC}°C)</span>
              <span className="font-mono text-emerald-400 font-semibold">+{params.acTempBumpC}°C</span>
            </div>
            <input
              type="range"
              min="0"
              max="5"
              step="1"
              value={params.acTempBumpC}
              onChange={(e) => setParams({ ...params, acTempBumpC: Number(e.target.value) })}
              className="w-full watt-slider"
            />
          </div>

          {/* Slider 3 */}
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-slate-300">Shift Peak Load Out of 6 PM–10 PM Window</span>
              <span className="font-mono text-cyan-400 font-semibold">{params.peakShiftPercent}% shifted</span>
            </div>
            <input
              type="range"
              min="0"
              max="50"
              step="5"
              value={params.peakShiftPercent}
              onChange={(e) => setParams({ ...params, peakShiftPercent: Number(e.target.value) })}
              className="w-full watt-slider"
            />
          </div>

          {/* Slider 4 */}
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-slate-300">Install APFC Capacitor Bank (Target Power Factor)</span>
              <span className="font-mono text-emerald-400 font-semibold">PF {params.capacitorPFTarget.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min="0.88"
              max="0.99"
              step="0.01"
              value={params.capacitorPFTarget}
              onChange={(e) => setParams({ ...params, capacitorPFTarget: Number(e.target.value) })}
              className="w-full watt-slider"
            />
          </div>

          {/* Slider 5 */}
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-slate-300 inline-flex items-center gap-1.5">
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                Add Rooftop Solar PV Capacity
              </span>
              <span className="font-mono text-amber-400 font-semibold">{params.solarKW} kW</span>
            </div>
            <input
              type="range"
              min="0"
              max="10"
              step="0.5"
              value={params.solarKW}
              onChange={(e) => setParams({ ...params, solarKW: Number(e.target.value) })}
              className="w-full watt-slider"
            />
          </div>
        </div>

        <div className="lg:col-span-2 p-6 rounded-xl bg-[#111827] border border-slate-800 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white mb-1">Baseline vs. Optimized Bill (₹)</h3>
            <p className="text-xs text-slate-400 mb-4">
              Includes tiered slab compression & kVAh PF penalty elimination
            </p>
          </div>

          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={compareData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" />
                <XAxis dataKey="name" tick={{ fill: '#CBD5E1', fontSize: 12 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <Tooltip
                  formatter={(v) => [`₹${v}`, 'Monthly Bill']}
                  contentStyle={{
                    backgroundColor: '#090D16',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="amount" radius={[8, 8, 0, 0]} barSize={56}>
                  {compareData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {result?.savings?.breakdown && (
            <div className="mt-4 pt-4 border-t border-slate-800 grid grid-cols-2 gap-2 text-[11px] font-mono text-slate-300">
              <span>Solar Offset: {result.savings.breakdown.solarGeneratedKWh} kWh</span>
              <span>AC Savings: {Math.round(result.savings.breakdown.acHoursSavedKWh + result.savings.breakdown.acTempSavedKWh)} kWh</span>
              <span>PF Penalty Cut: ₹{result.savings.breakdown.pfPenaltyEliminatedINR}</span>
              <span>ToU Peak Rebate: ₹{result.savings.breakdown.touRebateINR}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
