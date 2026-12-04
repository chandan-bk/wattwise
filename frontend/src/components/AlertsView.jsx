import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Radar,
  Moon,
  Gauge,
  Zap,
  ShieldAlert,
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

const SEVERITY_STYLES = {
  critical: 'bg-red-500/15 text-red-400 border-red-500/40',
  high: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  medium: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
  low: 'bg-slate-700/40 text-slate-300 border-slate-600',
};

const TYPE_META = {
  SPIKE: { label: 'Load Spike', icon: Zap, color: 'text-red-400' },
  PHANTOM_NIGHT: { label: 'Night Leak (1–5 AM)', icon: Moon, color: 'text-amber-400' },
  AFTER_HOURS: { label: 'After-Hours Ghost Load', icon: ShieldAlert, color: 'text-red-400' },
  LOW_PF: { label: 'Low PF Penalty (<0.90)', icon: Gauge, color: 'text-amber-400' },
  SLAB_CLIFF: { label: 'Tariff Slab Cliff', icon: AlertTriangle, color: 'text-cyan-400' },
};

export default function AlertsView({
  alerts,
  alertSummary,
  scanMeta,
  scanning,
  onRunScan,
  onResolve,
  livePF,
}) {
  const [filter, setFilter] = useState('open'); // 'open' | 'resolved' | 'all'

  const filtered = (alerts || []).filter((a) => {
    if (filter === 'open') return !a.resolved;
    if (filter === 'resolved') return a.resolved;
    return true;
  });

  const timelineData = [...(alerts || [])]
    .slice(0, 15)
    .reverse()
    .map((a) => ({
      time: new Date(a.timestamp).toLocaleString('en-IN', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      lossINR: a.estimatedLossINR || 0,
      type: a.type,
      severity: a.severity,
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Anomaly & Phantom Load Detective</h2>
          <p className="text-xs text-slate-400 mt-1">
            Python Isolation Forest + rolling Z-score + 1:00–5:00 AM Night-Baseline leak detection
            {scanMeta?.nightBaselineKW !== undefined && (
              <span className="ml-2 font-mono text-cyan-400">
                • Night Baseline: {scanMeta.nightBaselineKW} kW
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onRunScan}
          disabled={scanning}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#090D16] font-semibold text-xs transition disabled:opacity-60"
        >
          <Radar className={`w-4 h-4 ${scanning ? 'animate-spin' : ''}`} />
          {scanning ? 'Running Isolation Forest...' : 'Run ML Anomaly Scan'}
        </button>
      </div>

      {/* Summary KPI bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-[#111827] border border-slate-800">
          <span className="text-xs text-slate-400 block mb-1">Open Anomalies</span>
          <span className="text-2xl font-bold font-mono text-red-400">{alertSummary?.unresolved ?? 0}</span>
        </div>
        <div className="p-4 rounded-xl bg-[#111827] border border-slate-800">
          <span className="text-xs text-slate-400 block mb-1">Estimated Unresolved Wastage</span>
          <span className="text-2xl font-bold font-mono text-amber-400">
            ₹{(alertSummary?.totalUnresolvedLossINR ?? 0).toLocaleString('en-IN')}
          </span>
        </div>
        <div
          className={`p-4 rounded-xl border ${
            livePF < 0.9 ? 'bg-red-500/10 border-red-500/40' : 'bg-[#111827] border-slate-800'
          }`}
        >
          <span className="text-xs text-slate-400 block mb-1">Live Power Factor Guard</span>
          <div className="flex items-center justify-between">
            <span className={`text-2xl font-bold font-mono ${livePF < 0.9 ? 'text-red-400' : 'text-emerald-400'}`}>
              {Number(livePF || 0.94).toFixed(3)}
            </span>
            <span className="text-[11px] font-mono text-slate-400">Threshold 0.90</span>
          </div>
        </div>
      </div>

      {/* Anomaly Wastage Timeline */}
      {timelineData.length > 0 && (
        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-white">Anomaly Wastage Timeline (Est. ₹ Loss)</h3>
            <span className="text-[11px] font-mono text-slate-400">Latest {timelineData.length} events</span>
          </div>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timelineData} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" />
                <XAxis dataKey="time" tick={{ fill: '#94A3B8', fontSize: 10 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} unit=" ₹" />
                <Tooltip
                  formatter={(v, _name, props) => [`₹${v} (${props.payload.type})`, 'Est. Loss']}
                  contentStyle={{
                    backgroundColor: '#090D16',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="lossINR" radius={[4, 4, 0, 0]} barSize={28}>
                  {timelineData.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={
                        entry.severity === 'critical'
                          ? '#EF4444'
                          : entry.severity === 'high'
                          ? '#F59E0B'
                          : '#06B6D4'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex items-center gap-2">
        {[
          { id: 'open', label: 'Open Alerts' },
          { id: 'resolved', label: 'Resolved' },
          { id: 'all', label: 'All History' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition ${
              filter === tab.id
                ? 'bg-emerald-500/15 border-emerald-500 text-emerald-400'
                : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Alert List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="p-10 rounded-xl bg-[#111827] border border-slate-800 text-center">
            <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-white">No anomalies in this view</p>
            <p className="text-xs text-slate-400 mt-1">
              Click "Run ML Anomaly Scan" or inject a fault from the Live Demo Control Drawer to test detection.
            </p>
          </div>
        ) : (
          filtered.map((al) => {
            const meta = TYPE_META[al.type] || TYPE_META.SPIKE;
            const Icon = meta.icon;
            const sevClass = SEVERITY_STYLES[al.severity] || SEVERITY_STYLES.medium;
            return (
              <div
                key={al._id}
                className={`p-5 rounded-xl bg-[#111827] border transition ${
                  al.resolved ? 'border-slate-800/60 opacity-70' : 'border-slate-700'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 max-w-2xl">
                    <div className="w-10 h-10 rounded-lg bg-[#090D16] border border-slate-800 flex items-center justify-center shrink-0">
                      <Icon className={`w-5 h-5 ${meta.color}`} />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="text-sm font-semibold text-white">{meta.label}</span>
                        <span className={`text-[10px] uppercase font-mono px-2 py-0.5 rounded border ${sevClass}`}>
                          {al.severity}
                        </span>
                        {al.zoneId?.zoneName && (
                          <span className="text-[11px] font-mono text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded">
                            {al.zoneId.buildingName} → {al.zoneId.zoneName}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">{al.probableCause}</p>
                      <p className="text-xs text-emerald-400 mt-1.5">
                        <strong>Recommendation:</strong> {al.recommendation}
                      </p>
                      <div className="flex flex-wrap items-center gap-4 mt-2.5 text-[11px] font-mono text-slate-400">
                        <span>Expected: {al.expected_kWh} kWh</span>
                        <span className="text-red-300">Actual: {al.actual_kWh} kWh</span>
                        <span className="text-amber-300">Est. Loss: ₹{al.estimatedLossINR}</span>
                        <span>{new Date(al.timestamp).toLocaleString('en-IN')}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onResolve(al._id, !al.resolved)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition shrink-0 ${
                      al.resolved
                        ? 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                        : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                    }`}
                  >
                    {al.resolved ? 'Reopen Alert' : 'Mark Resolved'}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
