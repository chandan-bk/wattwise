import React from 'react';
import {
  AirVent,
  Flame,
  Refrigerator,
  Lightbulb,
  Monitor,
  PlugZap,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';

const COLORS = ['#10B981', '#06B6D4', '#F59E0B', '#8B5CF6', '#EC4899', '#64748B'];

const ICON_MAP = {
  ac: AirVent,
  geyser: Flame,
  fridge: Refrigerator,
  lighting: Lightbulb,
  workstations: Monitor,
  standby: PlugZap,
};

export default function NilmView({ nilm, loading, onRefresh }) {
  const appliances = nilm?.appliances || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Appliance & Load Intelligence (NILM)</h2>
          <p className="text-xs text-slate-400 mt-1">
            Non-Intrusive Load Monitoring using step-change power deltas (ΔP) & Power Factor signatures across last{' '}
            {nilm?.windowHours || 72}h ({nilm?.mlServiceOnline ? 'Python FastAPI Engine' : 'Fallback Engine'})
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#111827] border border-slate-700 hover:border-emerald-500 text-xs font-medium text-slate-200 transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Recalculate Signatures
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-white">Estimated Energy Share (%)</h3>
            <span className="text-xs font-mono text-emerald-400">
              {nilm?.totalKWh ?? 0} kWh • ₹{nilm?.totalCostINR ?? 0}
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={appliances}
                  dataKey="estimatedKWh"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={58}
                  outerRadius={92}
                  paddingAngle={3}
                >
                  {appliances.map((entry, idx) => (
                    <Cell key={entry.id} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) => [`${value} kWh`, 'Estimated']}
                  contentStyle={{
                    backgroundColor: '#090D16',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-white">Projected Monthly Cost by Appliance (₹)</h3>
            <span className="text-xs font-mono text-cyan-400">Rate ₹{nilm?.marginalRateINR ?? 6.75}/kWh</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={appliances} layout="vertical" margin={{ left: 20, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" />
                <XAxis type="number" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={135}
                  tick={{ fill: '#CBD5E1', fontSize: 11 }}
                />
                <Tooltip
                  formatter={(value) => [`₹${value}`, 'Monthly Est.']}
                  contentStyle={{
                    backgroundColor: '#090D16',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="monthlyProjectedINR" radius={[0, 6, 6, 0]}>
                  {appliances.map((entry, idx) => (
                    <Cell key={entry.id} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Appliance Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {appliances.map((app, idx) => {
          const Icon = ICON_MAP[app.id] || PlugZap;
          const accent = COLORS[idx % COLORS.length];
          return (
            <div
              key={app.id}
              className="p-5 rounded-xl bg-[#111827] border border-slate-800 hover:border-slate-700 transition flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center border"
                    style={{
                      backgroundColor: `${accent}18`,
                      borderColor: `${accent}44`,
                      color: accent,
                    }}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-white">{app.name}</h4>
                    <span className="text-[11px] text-slate-400">
                      {app.category} • PF Sig {app.powerFactorSignature}
                    </span>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold ${
                    app.isOn
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {app.isOn ? `ON • ${app.livePowerKW} kW` : 'OFF'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-800/80 text-xs">
                <div>
                  <span className="text-slate-500 block">72h Energy</span>
                  <span className="font-mono font-semibold text-white">{app.estimatedKWh} kWh</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Est. Cost</span>
                  <span className="font-mono font-semibold text-cyan-400">₹{app.estimatedCostINR}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Share</span>
                  <span className="font-mono font-semibold text-emerald-400">{app.sharePercent}%</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
