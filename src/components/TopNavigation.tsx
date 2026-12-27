import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  ChevronDown,
  LayoutGrid,
  Layers,
  Menu,
  Plus,
  ShieldAlert,
  TrendingUp,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PRESET_MISSIONS } from '../fixtures/presets';
import type { ConjunctionEvent, ConstraintValidation, MissionConfig } from '../lib/orbital/types';

export type RoutePath = '/' | '/missions' | '/analysis' | '/docs';

interface TopNavigationProps {
  route: RoutePath;
  onNavigate: (path: RoutePath) => void;
  aiMode: 'live' | 'mock';
  utcClock: string;
  isPlaying: boolean;
  onLoadPreset: (config: MissionConfig) => void;
  onNewMission: () => void;
  onOpenAlert?: (kind: 'conjunction' | 'validation') => void;
  conjunctions: ConjunctionEvent[];
  validation: ConstraintValidation;
}

function OrbitWeaverMark() {
  return (
    <svg viewBox="0 0 32 32" className="h-7 w-7 shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id="owPlanetGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#c4b5fd" />
          <stop offset="48%" stopColor="#7c3aed" />
          <stop offset="100%" stopColor="#38bdf8" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="8.2" fill="url(#owPlanetGrad)" />
      <ellipse
        cx="16"
        cy="16"
        rx="14"
        ry="5.2"
        transform="rotate(-24 16 16)"
        fill="none"
        stroke="#ddd6fe"
        strokeWidth="1.7"
      />
      <circle cx="26.5" cy="11.2" r="2.2" fill="#38bdf8" />
    </svg>
  );
}

export default function TopNavigation({
  route,
  onNavigate,
  aiMode,
  utcClock,
  isPlaying,
  onLoadPreset,
  onNewMission,
  onOpenAlert,
  conjunctions,
  validation,
}: TopNavigationProps) {
  const [presetOpen, setPresetOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const presetRef = useRef<HTMLDivElement | null>(null);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (presetRef.current && !presetRef.current.contains(e.target as Node)) {
        setPresetOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPresetOpen(false);
        setNotifOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const alertCount = conjunctions.length + validation.errors.length;

  const navItems: Array<{ path: RoutePath; label: string; icon: typeof LayoutGrid }> = [
    { path: '/', label: 'Workbench', icon: LayoutGrid },
    { path: '/missions', label: 'Missions', icon: Layers },
    { path: '/analysis', label: 'Analysis', icon: TrendingUp },
    { path: '/docs', label: 'Docs', icon: BookOpen },
  ];

  const handleNav = (path: RoutePath) => {
    onNavigate(path);
    setMobileMenuOpen(false);
  };

  return (
    <header className="ow-header-line relative z-40 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-violet-300/12 bg-[#050816]/95 px-3 sm:px-4 lg:px-5">
      {/* Left: Mobile Menu + Brand + Pill Nav */}
      <div className="flex items-center gap-2 sm:gap-3 md:gap-5 lg:gap-7 min-w-0">
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="inline-flex md:hidden items-center justify-center rounded-lg border border-white/10 bg-[#0d1226] p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer shrink-0"
          aria-label="Toggle navigation menu"
          aria-expanded={mobileMenuOpen}
        >
          {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={() => handleNav('/')}
          className="flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <OrbitWeaverMark />
          <span>OrbitWeaver</span>
        </button>

        <nav className="hidden md:flex items-center gap-1 rounded-xl border border-violet-300/10 bg-[#0a0f22]/90 p-1">
          {navItems.map(({ path, label, icon: Icon }) => {
            const active = route === path;
            return (
              <button
                key={path}
                type="button"
                onClick={() => handleNav(path)}
                className={`relative inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="owTopNavPill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="ow-btn-violet absolute inset-0 rounded-lg"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Right: Live Sim Badge, UTC Clock, Notifications, Presets, New Mission */}
      <div className="flex items-center gap-2 lg:gap-3 shrink-0">
        <div
          className={`hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
            isPlaying
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
          }`}
          title={aiMode === 'live' ? 'Live AI engine active' : 'Deterministic local mock mode'}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isPlaying ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
            }`}
          />
          <span>{aiMode === 'live' ? 'LIVE SIM' : 'LIVE SIM · MOCK AI'}</span>
        </div>

        <span className="hidden xl:inline ow-tabular text-xs text-slate-300 whitespace-nowrap">
          UTC {utcClock}
        </span>

        {/* Notifications popover */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => {
              setPresetOpen(false);
              setNotifOpen((v) => !v);
            }}
            className={`relative rounded-lg border p-1.5 transition-colors cursor-pointer ${
              notifOpen
                ? 'border-violet-400/50 bg-violet-500/20 text-white'
                : 'border-white/10 bg-[#0d1226] text-slate-300 hover:bg-white/8 hover:text-white'
            }`}
            aria-label="Mission alerts and notifications"
            aria-expanded={notifOpen}
          >
            <Bell className="h-4 w-4" />
            {alertCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-violet-500 px-1 text-[9px] font-bold text-white shadow">
                {alertCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="fixed left-3 right-3 top-16 z-50 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 rounded-2xl border border-violet-400/28 bg-[#0b1126]/98 p-3 shadow-2xl">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-100">Mission Alerts</span>
                <span className="ow-tabular text-[10px] text-slate-400">{alertCount} active</span>
              </div>
              {alertCount === 0 ? (
                <p className="py-3 text-xs text-slate-400">
                  All orbital constraints and 72-hour debris screens are nominal.
                </p>
              ) : (
                <div className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
                  {validation.errors.map((err, i) => (
                    <button
                      key={`err-${i}`}
                      type="button"
                      onClick={() => {
                        onOpenAlert?.('validation');
                        setNotifOpen(false);
                      }}
                      className="flex w-full items-start gap-2 rounded-xl border border-red-500/25 bg-red-950/30 p-2.5 text-left text-[11px] text-red-200 transition-colors hover:border-red-400/45 hover:bg-red-950/45 cursor-pointer"
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                      <span>{err}</span>
                    </button>
                  ))}
                  {conjunctions.slice(0, 5).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        onOpenAlert?.('conjunction');
                        setNotifOpen(false);
                      }}
                      className="w-full rounded-xl border border-white/8 bg-[#121a35] p-2.5 text-left text-[11px] transition-colors hover:border-violet-400/35 hover:bg-[#172042] cursor-pointer"
                    >
                      <div className="flex items-center justify-between font-medium">
                        <span className="flex items-center gap-1.5 truncate text-slate-100">
                          <ShieldAlert className="h-3 w-3 shrink-0 text-amber-400" />
                          {c.debrisName}
                        </span>
                        <span
                          className={`ow-tabular shrink-0 pl-2 ${
                            c.severity === 'critical' ? 'text-red-400' : 'text-amber-400'
                          }`}
                        >
                          {c.missDistanceKm.toFixed(2)} km
                        </span>
                      </div>
                      <div className="mt-0.5 text-slate-400">
                        vs {c.satName} · T+{Math.floor(c.tcaMinutes / 60)}h {c.tcaMinutes % 60}m
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Load Example dropdown */}
        <div className="relative" ref={presetRef}>
          <button
            type="button"
            onClick={() => {
              setNotifOpen(false);
              setPresetOpen((v) => !v);
            }}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 sm:px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              presetOpen
                ? 'border-violet-400/50 bg-violet-500/20 text-white'
                : 'border-white/12 bg-[#0d1226] text-slate-200 hover:bg-white/8'
            }`}
            aria-expanded={presetOpen}
            aria-label="Load example mission preset"
          >
            <span className="hidden sm:inline">Load Example</span>
            <Layers className="h-3.5 w-3.5 sm:hidden text-violet-300" />
            <ChevronDown
              className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                presetOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {presetOpen && (
            <div className="fixed left-3 right-3 top-16 z-50 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-72 rounded-2xl border border-violet-400/28 bg-[#0b1126]/98 p-1.5 shadow-2xl">
              {PRESET_MISSIONS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onLoadPreset(preset.config);
                    setPresetOpen(false);
                  }}
                  className="w-full rounded-xl px-3 py-2 text-left transition-colors hover:bg-violet-500/15 cursor-pointer"
                >
                  <div className="text-xs font-semibold text-slate-100">{preset.name}</div>
                  <div className="mt-0.5 ow-tabular text-[11px] text-slate-400">
                    {preset.config.numSats} sats · {preset.config.orbitType} · {preset.config.altitude} km
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* New Mission CTA */}
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            onNewMission();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg ow-btn-violet px-2 sm:px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
          aria-label="New Mission"
        >
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">New Mission</span>
        </button>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav className="absolute left-0 right-0 top-full z-50 flex flex-col gap-1 border-b border-violet-400/20 bg-[#070b1d]/98 p-3 shadow-2xl md:hidden">
          {navItems.map(({ path, label, icon: Icon }) => {
            const active = route === path;
            return (
              <button
                key={path}
                type="button"
                onClick={() => handleNav(path)}
                className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-medium cursor-pointer ${
                  active
                    ? 'ow-btn-violet text-white'
                    : 'text-slate-300 hover:bg-white/6 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </header>
  );
}
