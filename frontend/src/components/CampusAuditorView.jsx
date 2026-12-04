import React, { useState } from 'react';
import {
  Building2,
  Home,
  Clock,
  Ghost,
  Plus,
  Save,
  CheckCircle2,
} from 'lucide-react';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function CampusAuditorView({
  mode,
  zones,
  liveTick,
  onSwitchMode,
  onUpdateZone,
  onCreateZone,
}) {
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ start: '09:00', end: '17:00', activeDays: [1, 2, 3, 4, 5] });
  const [showAdd, setShowAdd] = useState(false);
  const [newZone, setNewZone] = useState({
    buildingName: mode === 'institution' ? 'Block A' : 'Residence Main',
    zoneName: '',
    zoneType: 'Lab Workstations',
    ratedCapacityKW: 6.0,
    start: '09:00',
    end: '17:00',
  });

  // Group zones by buildingName
  const grouped = (zones || []).reduce((acc, z) => {
    const b = z.buildingName || 'Primary Facility';
    if (!acc[b]) acc[b] = [];
    acc[b].push(z);
    return acc;
  }, {});

  const startEdit = (z) => {
    setEditingId(z._id);
    setEditForm({
      start: z.operatingHours?.start || '09:00',
      end: z.operatingHours?.end || '17:00',
      activeDays: z.operatingHours?.activeDays || [1, 2, 3, 4, 5],
    });
  };

  const toggleDay = (d) => {
    setEditForm((prev) => ({
      ...prev,
      activeDays: prev.activeDays.includes(d)
        ? prev.activeDays.filter((x) => x !== d)
        : [...prev.activeDays, d].sort(),
    }));
  };

  const handleSaveHours = async (zoneId) => {
    await onUpdateZone(zoneId, { operatingHours: editForm });
    setEditingId(null);
  };

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    if (!newZone.zoneName.trim()) return;
    await onCreateZone({
      mode,
      buildingName: newZone.buildingName,
      zoneName: newZone.zoneName,
      zoneType: newZone.zoneType,
      ratedCapacityKW: Number(newZone.ratedCapacityKW) || 5,
      operatingHours: {
        start: newZone.start,
        end: newZone.end,
        activeDays: mode === 'institution' ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6],
      },
    });
    setNewZone((prev) => ({ ...prev, zoneName: '' }));
    setShowAdd(false);
  };

  return (
    <div className="space-y-6">
      {/* Mode Switcher Card */}
      <div className="p-5 rounded-xl bg-[#111827] border border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Home / Institution Mode & Campus Auditor</h2>
          <p className="text-xs text-slate-400 mt-1">
            Switch tariff profiles, telemetry scale, and zone operating schedules. Institution Mode flags after-hours
            ghost loads automatically.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-[#090D16] p-1 border border-slate-800">
          <button
            type="button"
            onClick={() => onSwitchMode('home')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
              mode === 'home'
                ? 'bg-emerald-500 text-[#090D16]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Home className="w-4 h-4" />
            Home Mode (BESCOM Domestic)
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode('institution')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
              mode === 'institution'
                ? 'bg-cyan-500 text-[#090D16]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Building2 className="w-4 h-4" />
            Institution Mode (LT-3 Campus)
          </button>
        </div>
      </div>

      {/* Header + Add Zone */}
      <div className="flex items-center justify-between">
        <span className="text-xs font-mono uppercase tracking-wider text-slate-400">
          Configured {mode === 'institution' ? 'Campus Blocks & Labs' : 'Household Circuits'} ({zones?.length || 0})
        </span>
        <button
          type="button"
          onClick={() => setShowAdd(!showAdd)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111827] border border-slate-700 hover:border-emerald-500 text-xs font-medium text-slate-200 transition"
        >
          <Plus className="w-3.5 h-3.5 text-emerald-400" />
          Add Zone
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleAddSubmit}
          className="p-5 rounded-xl bg-[#111827] border border-emerald-500/40 grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
        >
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Building / Block</label>
            <input
              type="text"
              required
              value={newZone.buildingName}
              onChange={(e) => setNewZone({ ...newZone, buildingName: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Zone / Lab Name</label>
            <input
              type="text"
              required
              placeholder="e.g. AI Research Lab"
              value={newZone.zoneName}
              onChange={(e) => setNewZone({ ...newZone, zoneName: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Type</label>
            <input
              type="text"
              value={newZone.zoneType}
              onChange={(e) => setNewZone({ ...newZone, zoneType: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Capacity (kW)</label>
            <input
              type="number"
              step="0.5"
              value={newZone.ratedCapacityKW}
              onChange={(e) => setNewZone({ ...newZone, ratedCapacityKW: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-xs text-white"
            />
          </div>
          <div className="flex gap-2">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Start</label>
              <input
                type="time"
                value={newZone.start}
                onChange={(e) => setNewZone({ ...newZone, start: e.target.value })}
                className="w-full px-2 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">End</label>
              <input
                type="time"
                value={newZone.end}
                onChange={(e) => setNewZone({ ...newZone, end: e.target.value })}
                className="w-full px-2 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-xs text-white"
              />
            </div>
          </div>
          <button
            type="submit"
            className="py-2 px-4 rounded-lg bg-emerald-500 text-[#090D16] font-semibold text-xs hover:bg-emerald-400"
          >
            Create Zone
          </button>
        </form>
      )}

      {/* Building Hierarchy */}
      {Object.entries(grouped).map(([building, bZones]) => (
        <div key={building} className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-cyan-400">
            <Building2 className="w-4 h-4" />
            <span>{building}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {bZones.map((z) => {
              const m = z.metrics || {};
              const isTickingThisZone = liveTick && String(liveTick.zoneId) === String(z._id);
              const liveDrawKW = isTickingThisZone ? liveTick.power_kW : (m.latestPowerKW ?? 0);
              const liveZonePF = isTickingThisZone ? liveTick.powerFactor : (m.avgPF ?? 0.94);
              const ghostActive =
                mode === 'institution' && m.isCurrentlyOutsideHours && liveDrawKW > 1.0;
              const ghost = ghostActive || m.afterHoursCount48h > 0;
              const isEditing = editingId === z._id;

              return (
                <div
                  key={z._id}
                  className={`p-5 rounded-xl bg-[#111827] border transition ${
                    ghostActive
                      ? 'border-red-500/60 bg-red-500/5'
                      : isTickingThisZone
                      ? 'border-emerald-500/60'
                      : ghost
                      ? 'border-amber-500/40'
                      : 'border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-base font-semibold text-white">{z.zoneName}</h4>
                        {isTickingThisZone && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-mono">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                            TICK
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-400">
                        {z.zoneType} • Rated {z.ratedCapacityKW} kW
                      </span>
                    </div>

                    {ghostActive ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/20 border border-red-500/40 text-red-300 text-[11px] font-mono">
                        <Ghost className="w-3.5 h-3.5" />
                        After-Hours Ghost Load
                      </span>
                    ) : m.afterHoursCount48h > 0 ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-mono">
                        <Ghost className="w-3.5 h-3.5" />
                        {m.afterHoursKWh48h} kWh After-Hours (48h)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 text-[11px] font-mono">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Schedule Compliant
                      </span>
                    )}
                  </div>

                  {/* Metrics */}
                  <div className="grid grid-cols-3 gap-3 p-3 rounded-lg bg-[#090D16] border border-slate-800/80 mb-3 text-xs">
                    <div>
                      <span className="text-slate-500 block">Live Draw</span>
                      <span className="font-mono font-bold text-white">{Number(liveDrawKW).toFixed(2)} kW</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">MTD Usage</span>
                      <span className="font-mono font-bold text-cyan-400">{m.mtdKWh ?? 0} kWh</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">{isTickingThisZone ? 'Live PF' : 'Avg PF'}</span>
                      <span
                        className={`font-mono font-bold ${
                          Number(liveZonePF) < 0.9 ? 'text-red-400' : 'text-emerald-400'
                        }`}
                      >
                        {Number(liveZonePF).toFixed(3)}
                      </span>
                    </div>
                  </div>

                  {/* Operating Hours Config */}
                  {isEditing ? (
                    <div className="p-3 rounded-lg bg-[#090D16] border border-emerald-500/40 space-y-2.5">
                      <div className="flex items-center gap-3">
                        <div className="flex-1">
                          <label className="block text-[10px] text-slate-400 mb-1">Start</label>
                          <input
                            type="time"
                            value={editForm.start}
                            onChange={(e) => setEditForm({ ...editForm, start: e.target.value })}
                            className="w-full px-2 py-1 rounded bg-[#111827] border border-slate-700 text-xs text-white"
                          />
                        </div>
                        <div className="flex-1">
                          <label className="block text-[10px] text-slate-400 mb-1">End</label>
                          <input
                            type="time"
                            value={editForm.end}
                            onChange={(e) => setEditForm({ ...editForm, end: e.target.value })}
                            className="w-full px-2 py-1 rounded bg-[#111827] border border-slate-700 text-xs text-white"
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {DAY_LABELS.map((lbl, idx) => (
                          <button
                            key={lbl}
                            type="button"
                            onClick={() => toggleDay(idx)}
                            className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                              editForm.activeDays.includes(idx)
                                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                                : 'bg-[#111827] border-slate-700 text-slate-500'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-2.5 py-1 text-xs text-slate-400 hover:text-white"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveHours(z._id)}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded bg-emerald-500 text-[#090D16] text-xs font-semibold"
                        >
                          <Save className="w-3 h-3" /> Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                        {z.operatingHours?.start}–{z.operatingHours?.end} (
                        {(z.operatingHours?.activeDays || []).map((d) => DAY_LABELS[d]).join(', ')})
                      </span>
                      <button
                        type="button"
                        onClick={() => startEdit(z)}
                        className="text-cyan-400 hover:text-cyan-300 font-medium"
                      >
                        Edit Hours
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
