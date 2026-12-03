import React, { useState } from 'react';
import { Zap, ShieldCheck, Activity, ArrowRight, Sparkles } from 'lucide-react';
import { authApi } from '../services/api';

export default function AuthScreen({ onAuthSuccess }) {
  const [isRegister, setIsRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('demo@wattwise.in');
  const [password, setPassword] = useState('wattwise123');
  const [activeMode, setActiveMode] = useState('home');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = isRegister
        ? await authApi.register({ name, email, password, activeMode })
        : await authApi.login({ email, password });
      localStorage.setItem('wattwise_token', data.token);
      onAuthSuccess(data.user);
    } catch (err) {
      setError(err.response?.data?.error || 'Authentication failed. Ensure backend & MongoDB are running.');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = () => {
    setIsRegister(false);
    setEmail('demo@wattwise.in');
    setPassword('wattwise123');
    setError('');
  };

  return (
    <div className="min-h-screen bg-[#090D16] flex items-center justify-center p-4 relative overflow-hidden">
      {/* Subtle emerald/cyan ambient glow */}
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-4xl grid md:grid-cols-2 bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
        {/* Left brand panel */}
        <div className="p-8 bg-gradient-to-br from-[#0F172A] to-[#090D16] border-b md:border-b-0 md:border-r border-slate-800 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-medium mb-6">
              <Sparkles className="w-3.5 h-3.5" />
              Power-Quality & NILM Intelligence
            </div>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <Zap className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white">WattWise</h1>
                <p className="text-xs text-slate-400">Smart Electricity Analyzer</p>
              </div>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed mb-6">
              Real-time kW telemetry, BESCOM tiered tariff slab cliff prediction, Python Isolation Forest
              anomaly detection, and institutional campus after-hours auditing.
            </p>
          </div>

          <div className="space-y-3 text-xs text-slate-400">
            <div className="flex items-center gap-2.5">
              <Activity className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Live 3-second Socket.IO smart-meter stream & ΔP NILM disaggregation</span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>Power Factor (PF &lt; 0.90) penalty guard & 1–5 AM night-leak radar</span>
            </div>
          </div>
        </div>

        {/* Right form panel */}
        <div className="p-8">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold text-white">
              {isRegister ? 'Create WattWise Account' : 'Command Center Sign In'}
            </h2>
            {!isRegister && (
              <button
                type="button"
                onClick={fillDemo}
                className="text-xs px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/20 transition"
              >
                Use Demo Account
              </button>
            )}
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegister && (
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Full Name / Organization</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Dr. Ananya Rao / PES Campus"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#090D16] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#090D16] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#090D16] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            {isRegister && (
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Initial Workspace Mode</label>
                <div className="grid grid-cols-2 gap-2">
                  {['home', 'institution'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setActiveMode(m)}
                      className={`py-2 px-3 rounded-lg text-xs font-medium border capitalize transition ${
                        activeMode === m
                          ? 'bg-emerald-500/15 border-emerald-500 text-emerald-400'
                          : 'bg-[#090D16] border-slate-700 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {m} Mode
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#090D16] font-semibold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              {loading ? 'Authenticating...' : isRegister ? 'Create Workspace' : 'Enter Command Center'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span>{isRegister ? 'Already have an account?' : 'Need a fresh workspace?'}</span>
            <button
              type="button"
              onClick={() => {
                setIsRegister(!isRegister);
                setError('');
              }}
              className="text-cyan-400 hover:text-cyan-300 font-medium"
            >
              {isRegister ? 'Sign In' : 'Register Account'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
