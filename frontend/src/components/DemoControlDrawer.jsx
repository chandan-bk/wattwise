import React, { useRef, useState } from 'react';
import {
  ChevronUp,
  ChevronDown,
  Play,
  Pause,
  Zap,
  Gauge,
  RotateCcw,
  Upload,
  Download,
  FileSpreadsheet,
  Radio,
} from 'lucide-react';
import { readingsApi } from '../services/api';

export default function DemoControlDrawer({
  simStatus,
  mode,
  lastEventMsg,
  onToggleSim,
  onInjectSpike,
  onInjectPfDrop,
  onReset,
  onCsvUploaded,
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const fileRef = useRef(null);

  const runAction = async (fn) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setUploadStatus('Uploading CSV...');
    try {
      const res = await readingsApi.uploadCsv(file, mode);
      setUploadStatus(res.message || `Ingested ${res.insertedCount} rows`);
      if (onCsvUploaded) onCsvUploaded();
    } catch (err) {
      setUploadStatus(err.response?.data?.error || 'CSV upload failed');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleDownloadSampleCsv = () => {
    const now = Date.now();
    const lines = ['timestamp,power_kW,voltage_V,current_A,powerFactor,reactive_kVAR,energy_kWh'];
    for (let i = 24; i >= 1; i -= 1) {
      const ts = new Date(now - i * 3600 * 1000).toISOString();
      const base = mode === 'institution' ? 6.4 : 1.35;
      const p = Number((base + Math.sin(i / 3) * (mode === 'institution' ? 2.1 : 0.65)).toFixed(3));
      const pf = i === 3 ? 0.81 : 0.94;
      const v = 230.2;
      const q = Number((p * Math.tan(Math.acos(pf))).toFixed(3));
      const a = Number(((p * 1000) / (v * pf)).toFixed(2));
      lines.push(`${ts},${p},${v},${a},${pf},${q},${p}`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `wattwise_sample_${mode}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportReadingsCsv = async () => {
    setBusy(true);
    setUploadStatus('Exporting CSV...');
    try {
      const blob = await readingsApi.exportCsv(mode, 72);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `wattwise_${mode}_readings.csv`;
      link.click();
      URL.revokeObjectURL(url);
      setUploadStatus('Exported 72h CSV');
    } catch (err) {
      setUploadStatus('CSV export failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-800 bg-[#0B1120]/95 backdrop-blur-md shadow-2xl">
      {/* Compact bar */}
      <div className="max-w-[1600px] mx-auto px-4 py-2 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="flex items-center gap-2.5 text-xs font-semibold text-slate-200 hover:text-emerald-400 transition"
        >
          <Radio
            className={`w-4 h-4 ${
              simStatus?.enabled ? 'text-emerald-400 animate-pulse' : 'text-slate-500'
            }`}
          />
          <span>Live Demo Control Drawer</span>
          <span
            className={`px-2 py-0.5 rounded font-mono text-[10px] ${
              simStatus?.faultMode === 'spike'
                ? 'bg-red-500/20 text-red-300'
                : simStatus?.faultMode === 'pf_drop'
                ? 'bg-amber-500/20 text-amber-300'
                : 'bg-emerald-500/15 text-emerald-400'
            }`}
          >
            {simStatus?.faultMode === 'spike'
              ? 'FAULT: SPIKE'
              : simStatus?.faultMode === 'pf_drop'
              ? 'FAULT: LOW PF (0.78)'
              : simStatus?.enabled
              ? 'SIMULATOR ACTIVE (3s)'
              : 'SIMULATOR PAUSED'}
          </span>
          {open ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </button>

        <div className="hidden md:flex items-center gap-3 text-[11px] font-mono text-slate-400 truncate">
          <span>{lastEventMsg || 'Socket.IO stream ready'}</span>
        </div>
      </div>

      {/* Expandable presentation controls */}
      {open && (
        <div className="max-w-[1600px] mx-auto px-4 pb-4 pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction(onToggleSim)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition ${
                simStatus?.enabled
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
              }`}
            >
              {simStatus?.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {simStatus?.enabled ? 'Pause 3s Simulator' : 'Start 3s Simulator'}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => runAction(onInjectSpike)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-500/15 border border-red-500/40 text-red-300 hover:bg-red-500/25 text-xs font-semibold transition"
            >
              <Zap className="w-3.5 h-3.5" />
              Inject 4.8 kW Spike
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => runAction(onInjectPfDrop)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500/25 text-xs font-semibold transition"
            >
              <Gauge className="w-3.5 h-3.5" />
              Inject PF Drop (0.78)
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => runAction(onReset)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:border-emerald-500 text-xs font-semibold transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Baseline
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {uploadStatus && <span className="text-xs font-mono text-cyan-400">{uploadStatus}</span>}
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadSampleCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#111827] border border-slate-700 text-slate-300 hover:text-white text-xs font-medium transition"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              Sample CSV
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleExportReadingsCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#111827] border border-slate-700 text-slate-300 hover:text-white text-xs font-medium transition"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              Export 72h CSV
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/25 text-xs font-semibold transition"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Meter CSV
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
