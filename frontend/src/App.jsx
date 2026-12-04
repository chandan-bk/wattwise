import React, { useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import {
  LayoutDashboard,
  Cpu,
  ShieldAlert,
  Building2,
  Sliders,
  Zap,
  LogOut,
  Home,
  Bell,
  Menu,
  X,
  Settings,
} from 'lucide-react';
import {
  SOCKET_URL,
  authApi,
  dashboardApi,
  alertsApi,
  zonesApi,
  simulatorApi,
} from './services/api';
import AuthScreen from './components/AuthScreen';
import OverviewView from './components/OverviewView';
import NilmView from './components/NilmView';
import AlertsView from './components/AlertsView';
import CampusAuditorView from './components/CampusAuditorView';
import WhatIfView from './components/WhatIfView';
import DemoControlDrawer from './components/DemoControlDrawer';
import SettingsModal from './components/SettingsModal';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview Dashboard', icon: LayoutDashboard },
  { id: 'nilm', label: 'Appliance Intelligence', icon: Cpu },
  { id: 'alerts', label: 'Anomaly & Phantom', icon: ShieldAlert },
  { id: 'campus', label: 'Mode & Campus Auditor', icon: Building2 },
  { id: 'whatif', label: 'What-If & PDF Audit', icon: Sliders },
];

export default function App() {
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activeView, setActiveView] = useState('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [summary, setSummary] = useState(null);
  const [nilm, setNilm] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [alertSummary, setAlertSummary] = useState({ unresolved: 0, totalUnresolvedLossINR: 0 });
  const [scanMeta, setScanMeta] = useState(null);
  const [zones, setZones] = useState([]);

  const [loadingDash, setLoadingDash] = useState(false);
  const [scanningAlerts, setScanningAlerts] = useState(false);

  const [liveTick, setLiveTick] = useState(null);
  const [liveHistory, setLiveHistory] = useState([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [simStatus, setSimStatus] = useState({ enabled: true, intervalMs: 3000, faultMode: 'normal' });
  const [lastEventMsg, setLastEventMsg] = useState('');
  const [toastAlert, setToastAlert] = useState(null);

  const mode = user?.activeMode || 'home';

  const loadWorkspaceData = useCallback(async (targetMode) => {
    if (!targetMode) return;
    setLoadingDash(true);
    try {
      const [sumRes, nilmRes, alertRes, zoneRes, simRes] = await Promise.all([
        dashboardApi.summary(targetMode),
        dashboardApi.nilm(targetMode),
        alertsApi.list(targetMode),
        zonesApi.list(targetMode),
        simulatorApi.status(),
      ]);
      setSummary(sumRes);
      setNilm(nilmRes);
      setAlerts(alertRes.alerts || []);
      setAlertSummary(alertRes.summary || { unresolved: 0, totalUnresolvedLossINR: 0 });
      setZones(zoneRes.zones || []);
      setSimStatus(simRes);
    } catch (err) {
      console.error('Failed loading workspace data:', err);
    } finally {
      setLoadingDash(false);
    }
  }, []);

  // Check existing JWT on mount
  useEffect(() => {
    const token = localStorage.getItem('wattwise_token');
    if (!token) {
      setAuthChecking(false);
      return;
    }
    authApi
      .me()
      .then((res) => {
        setUser(res.user);
      })
      .catch(() => {
        localStorage.removeItem('wattwise_token');
      })
      .finally(() => setAuthChecking(false));
  }, []);

  // Load data whenever user or activeMode changes
  useEffect(() => {
    if (user) {
      loadWorkspaceData(user.activeMode);
    }
  }, [user?.id, user?.activeMode, loadWorkspaceData]);

  const applyTickPacket = useCallback(
    (packet) => {
      if (!packet || packet.mode !== mode) return;
      setLiveTick(packet);
      setLiveHistory((prev) => [
        ...prev.slice(-29),
        {
          time: new Date(packet.timestamp).toLocaleTimeString('en-IN', {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          power_kW: packet.power_kW,
          powerFactor: packet.powerFactor,
          zoneName: packet.zoneName,
        },
      ]);
      setLastEventMsg(
        `[${new Date(packet.timestamp).toLocaleTimeString()}] ${packet.zoneName}: ${packet.power_kW} kW • PF ${packet.powerFactor}`
      );
    },
    [mode]
  );

  const applyIncomingAlert = useCallback(
    (newAlert) => {
      if (!newAlert || newAlert.mode !== mode) return;
      setAlerts((prev) => (prev.some((a) => a._id === newAlert._id) ? prev : [newAlert, ...prev]));
      setAlertSummary((prev) => ({
        ...prev,
        unresolved: (prev.unresolved || 0) + 1,
        totalUnresolvedLossINR: Number(
          ((prev.totalUnresolvedLossINR || 0) + (newAlert.estimatedLossINR || 0)).toFixed(2)
        ),
      }));
      setToastAlert(newAlert);
      setTimeout(() => setToastAlert(null), 6000);
    },
    [mode]
  );

  // Connect Socket.IO (local) OR 3s serverless tick polling (Vercel) once authenticated
  useEffect(() => {
    if (!user) return undefined;

    if (SOCKET_URL) {
      const socket = io(SOCKET_URL, { transports: ['websocket', 'polling'] });
      socket.on('meter:tick', applyTickPacket);
      socket.on('alert:new', applyIncomingAlert);
      socket.on('simulator:status', (status) => setSimStatus(status));
      return () => socket.disconnect();
    }

    if (!simStatus?.enabled) return undefined;
    const pollTimer = setInterval(() => {
      simulatorApi
        .trigger('tick', user.activeMode)
        .then((res) => {
          if (res?.reading) applyTickPacket(res.reading);
          if (res?.alert) applyIncomingAlert(res.alert);
          if (res?.status) setSimStatus(res.status);
        })
        .catch(() => {});
    }, simStatus.intervalMs || 3000);

    return () => clearInterval(pollTimer);
  }, [user?.id, user?.activeMode, simStatus?.enabled, simStatus?.intervalMs, applyTickPacket, applyIncomingAlert]);

  const handleSwitchMode = async (nextMode) => {
    if (nextMode === mode) return;
    try {
      const res = await authApi.switchMode(nextMode);
      setLiveTick(null);
      setLiveHistory([]);
      setUser(res.user);
    } catch (err) {
      console.error('Mode switch failed:', err);
    }
  };

  const handleSaveSettings = async (payload) => {
    const res = await authApi.updateSettings(payload);
    setUser(res.user);
    await loadWorkspaceData(res.user.activeMode);
  };

  const handleRunScan = async () => {
    setScanningAlerts(true);
    try {
      const scanRes = await alertsApi.scan(mode);
      setScanMeta(scanRes);
      const alertRes = await alertsApi.list(mode);
      setAlerts(alertRes.alerts || []);
      setAlertSummary(alertRes.summary || { unresolved: 0, totalUnresolvedLossINR: 0 });
    } finally {
      setScanningAlerts(false);
    }
  };

  const handleResolveAlert = async (id, resolved) => {
    await alertsApi.resolve(id, resolved);
    const alertRes = await alertsApi.list(mode);
    setAlerts(alertRes.alerts || []);
    setAlertSummary(alertRes.summary || { unresolved: 0, totalUnresolvedLossINR: 0 });
  };

  const handleUpdateZone = async (id, payload) => {
    await zonesApi.update(id, payload);
    const zoneRes = await zonesApi.list(mode);
    setZones(zoneRes.zones || []);
  };

  const handleCreateZone = async (payload) => {
    await zonesApi.create(payload);
    const zoneRes = await zonesApi.list(mode);
    setZones(zoneRes.zones || []);
  };

  const handleLogout = () => {
    localStorage.removeItem('wattwise_token');
    setUser(null);
    setSummary(null);
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#090D16] flex items-center justify-center text-emerald-400 font-mono text-sm">
        Initializing WattWise Telemetry...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthSuccess={setUser} />;
  }

  const livePF = liveTick?.powerFactor ?? summary?.live?.powerFactor ?? 0.94;

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100 flex pb-16">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 w-64 bg-[#0B1120] border-r border-slate-800/90 flex flex-col justify-between transition-transform lg:translate-x-0 lg:static ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5">
          <div className="flex items-center justify-between mb-8">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight text-white">WattWise</h1>
                <span className="text-[10px] font-mono uppercase tracking-widest text-emerald-400">
                  Energy Intel v2
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="lg:hidden text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveView(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-medium transition ${
                    active
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </span>
                  {item.id === 'alerts' && alertSummary.unresolved > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-red-500/20 text-red-400 font-mono text-[10px]">
                      {alertSummary.unresolved}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-5 pb-16 border-t border-slate-800/80 space-y-3">
          <div className="p-3 rounded-xl bg-[#111827] border border-slate-800">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 block">Signed In</span>
            <p className="text-xs font-semibold text-white truncate">{user.name}</p>
            <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-800/70 hover:bg-slate-800 text-xs text-slate-300 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 bg-[#090D16]/90 backdrop-blur border-b border-slate-800/80 px-5 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-[#111827] border border-slate-800 text-slate-300"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-sm font-semibold text-white">
                {NAV_ITEMS.find((n) => n.id === activeView)?.label}
              </h2>
              <p className="text-[11px] text-slate-400">
                {summary?.tariff ? `${summary.tariff.provider} ${summary.tariff.category}` : 'Loading tariff...'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Quick Home / Institution Mode Pill */}
            <div className="inline-flex rounded-lg bg-[#111827] p-0.5 border border-slate-800">
              <button
                type="button"
                onClick={() => handleSwitchMode('home')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
                  mode === 'home' ? 'bg-emerald-500 text-[#090D16] font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Home className="w-3.5 h-3.5" />
                Home
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('institution')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
                  mode === 'institution' ? 'bg-cyan-500 text-[#090D16] font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                Institution
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="p-2 rounded-lg bg-[#111827] border border-slate-800 text-slate-300 hover:border-emerald-500/60 hover:text-emerald-400 transition"
              title="Tariff & Budget Settings"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setActiveView('alerts')}
              className="relative p-2 rounded-lg bg-[#111827] border border-slate-800 text-slate-300 hover:border-slate-700"
              title="Open Anomaly Alerts"
            >
              <Bell className="w-4 h-4" />
              {alertSummary.unresolved > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-[10px] font-bold text-white flex items-center justify-center">
                  {alertSummary.unresolved}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Live Toast for newly injected Socket.IO alert */}
        {toastAlert && (
          <div className="mx-5 mt-4 p-3.5 rounded-xl bg-red-500/15 border border-red-500/50 flex items-center justify-between gap-4 animate-pulse">
            <div className="text-xs text-red-200">
              <strong className="text-red-300 uppercase mr-2">[{toastAlert.type}]</strong>
              {toastAlert.probableCause}
            </div>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="p-2 rounded-lg bg-[#111827] border border-slate-800 text-slate-300 hover:border-emerald-500/60 hover:text-emerald-400 transition"
              title="Tariff & Budget Settings"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setActiveView('alerts')}
              className="px-3 py-1 rounded bg-red-500 text-white text-[11px] font-semibold shrink-0"
            >
              Inspect
            </button>
          </div>
        )}

        <main className="flex-1 p-5 max-w-[1600px] w-full mx-auto">
          {activeView === 'overview' && (
            <OverviewView
              summary={summary}
              liveTick={liveTick}
              liveHistory={liveHistory}
              loading={loadingDash}
            />
          )}
          {activeView === 'nilm' && (
            <NilmView
              nilm={nilm}
              loading={loadingDash}
              onRefresh={() => dashboardApi.nilm(mode).then(setNilm)}
            />
          )}
          {activeView === 'alerts' && (
            <AlertsView
              alerts={alerts}
              alertSummary={alertSummary}
              scanMeta={scanMeta}
              scanning={scanningAlerts}
              onRunScan={handleRunScan}
              onResolve={handleResolveAlert}
              livePF={livePF}
            />
          )}
          {activeView === 'campus' && (
            <CampusAuditorView
              mode={mode}
              zones={zones}
              liveTick={liveTick}
              onSwitchMode={handleSwitchMode}
              onUpdateZone={handleUpdateZone}
              onCreateZone={handleCreateZone}
            />
          )}
          {activeView === 'whatif' && (
            <WhatIfView user={user} mode={mode} summary={summary} nilm={nilm} alerts={alerts} />
          )}
        </main>
      </div>

      {/* Tariff & Budget Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        user={user}
        mode={mode}
        onSave={handleSaveSettings}
      />

      {/* Pinned Presentation Demo Control Drawer */}
      <DemoControlDrawer
        simStatus={simStatus}
        mode={mode}
        lastEventMsg={lastEventMsg}
        onToggleSim={() => simulatorApi.trigger('toggle', mode).then(setSimStatus)}
        onInjectSpike={() =>
          simulatorApi.injectSpike(mode).then((res) => {
            if (res.status) setSimStatus(res.status);
            if (!SOCKET_URL && res.reading) applyTickPacket(res.reading);
            if (!SOCKET_URL && res.alert) applyIncomingAlert(res.alert);
          })
        }
        onInjectPfDrop={() =>
          simulatorApi.injectPfDrop(mode).then((res) => {
            if (res.status) setSimStatus(res.status);
            if (!SOCKET_URL && res.reading) applyTickPacket(res.reading);
            if (!SOCKET_URL && res.alert) applyIncomingAlert(res.alert);
          })
        }
        onReset={() =>
          simulatorApi.reset(mode).then((res) => {
            if (res.status) setSimStatus(res.status);
            if (!SOCKET_URL && res.reading) applyTickPacket(res.reading);
            loadWorkspaceData(mode);
          })
        }
        onCsvUploaded={() => loadWorkspaceData(mode)}
      />
    </div>
  );
}
