import React, { useEffect, useState } from 'react';
import { X, Save, IndianRupee, Receipt, Check } from 'lucide-react';
import { tariffsApi } from '../services/api';

export default function SettingsModal({ isOpen, onClose, user, mode, onSave }) {
  const [tariffs, setTariffs] = useState([]);
  const [selectedTariffId, setSelectedTariffId] = useState(user?.stateTariffId || '');
  const [monthlyBudgetINR, setMonthlyBudgetINR] = useState(user?.monthlyBudgetINR || 2400);
  const [name, setName] = useState(user?.name || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedTariffId(user?.stateTariffId || '');
    setMonthlyBudgetINR(user?.monthlyBudgetINR || (mode === 'institution' ? 28000 : 2400));
    setName(user?.name || '');
    tariffsApi
      .list(mode)
      .then((res) => {
        const list = res.tariffs || [];
        setTariffs(list);
        if (!user?.stateTariffId && list.length > 0) {
          setSelectedTariffId(list[0]._id);
        }
      })
      .catch((err) => console.error('Failed loading tariffs:', err));
  }, [isOpen, mode, user?.stateTariffId, user?.monthlyBudgetINR, user?.name]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        name: name.trim() || user.name,
        monthlyBudgetINR: Number(monthlyBudgetINR) || 2400,
        stateTariffId: selectedTariffId || undefined,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#111827] border border-slate-700 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">Tariff Plan & Budget Settings</h3>
            <p className="text-xs text-slate-400">
              Active Workspace: <span className="uppercase font-mono text-emerald-400">{mode}</span>
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Display Name / Facility</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#090D16] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5 flex items-center gap-1.5">
              <IndianRupee className="w-3.5 h-3.5 text-amber-400" />
              Monthly Electricity Budget (₹)
            </label>
            <input
              type="number"
              min="200"
              step="100"
              required
              value={monthlyBudgetINR}
              onChange={(e) => setMonthlyBudgetINR(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#090D16] border border-slate-700 text-sm font-mono text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-2 flex items-center gap-1.5">
              <Receipt className="w-3.5 h-3.5 text-cyan-400" />
              State Utility Tariff Slab Schedule
            </label>
            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {tariffs.map((t) => {
                const selected = String(selectedTariffId) === String(t._id);
                return (
                  <button
                    key={t._id}
                    type="button"
                    onClick={() => setSelectedTariffId(t._id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition ${
                      selected
                        ? 'bg-emerald-500/10 border-emerald-500'
                        : 'bg-[#090D16] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-semibold text-white">
                        {t.provider} — {t.category} ({t.state})
                      </span>
                      {selected && <Check className="w-4 h-4 text-emerald-400" />}
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-slate-400">
                      {t.slabs.map((s, idx) => (
                        <span key={idx} className="px-2 py-0.5 rounded bg-[#111827] border border-slate-800">
                          {s.upToUnits ? `≤${s.upToUnits}u` : 'Top'}: ₹{s.ratePerUnitINR}
                        </span>
                      ))}
                      <span className="px-2 py-0.5 rounded bg-[#111827] border border-slate-800">
                        Fixed ₹{t.fixedChargeINR}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#090D16] text-xs font-semibold transition disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Apply Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
