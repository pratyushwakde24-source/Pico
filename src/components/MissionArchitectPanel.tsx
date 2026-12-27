import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Check,
  ChevronDown,
  Compass,
  Flame,
  Globe,
  Layers,
  Orbit,
  RefreshCw,
  RotateCcw,
  Send,
  Snowflake,
  Sparkles,
  Trees,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ConstraintValidation, CoverageReport, MissionConfig } from '../lib/orbital/types';
import type { ReferenceLayerFlags } from './globe/OrbitGlobe';

interface MissionArchitectPanelProps {
  mode: 'architect' | 'configure';
  onModeChange: (mode: 'architect' | 'configure') => void;
  config: MissionConfig;
  draftConfig: MissionConfig;
  onDraftChange: (updater: (prev: MissionConfig) => MissionConfig) => void;
  onApplyDraft: () => void;
  onResetDraft: () => void;
  coverage: CoverageReport;
  validation: ConstraintValidation;
  goalInput: string;
  onGoalInputChange: (val: string) => void;
  onGenerate: (overrideGoal?: string) => void;
  isDesigning: boolean;
  designError: string | null;
  onSaveMission: () => void;
  saveToast: string | null;
  layers: ReferenceLayerFlags;
  onToggleLayer: (key: keyof ReferenceLayerFlags) => void;
  debrisCount: number;
  aiMode: 'live' | 'mock';
  onViewGlobe?: () => void;
}

const EXAMPLE_CHIPS = [
  {
    label: 'Deforestation',
    icon: Trees,
    iconColor: 'text-emerald-400',
    goal: 'Monitor Amazon deforestation with daily revisit using optical pico-satellites',
  },
  {
    label: 'Polar ice melt',
    icon: Snowflake,
    iconColor: 'text-sky-400',
    goal: 'Track Arctic and Antarctic polar ice melt and albedo radiation continuously',
  },
  {
    label: 'Wildfires',
    icon: Flame,
    iconColor: 'text-amber-400',
    goal: 'Detect wildfires early with thermal infrared sensors and frequent revisit',
  },
];

export default function MissionArchitectPanel({
  mode,
  onModeChange,
  config,
  draftConfig,
  onDraftChange,
  onApplyDraft,
  onResetDraft,
  coverage,
  validation,
  goalInput,
  onGoalInputChange,
  onGenerate,
  isDesigning,
  designError,
  onSaveMission,
  saveToast,
  layers,
  onToggleLayer,
  debrisCount,
  aiMode,
  onViewGlobe,
}: MissionArchitectPanelProps) {
  const [reasoningOpen, setReasoningOpen] = useState(false);
  const [appliedToast, setAppliedToast] = useState(false);

  const isDirty =
    draftConfig.altitude !== config.altitude ||
    draftConfig.inclination !== config.inclination ||
    draftConfig.numSats !== config.numSats ||
    Math.min(draftConfig.numPlanes, draftConfig.numSats) !== config.numPlanes ||
    draftConfig.sensorFOV !== config.sensorFOV ||
    draftConfig.massPerSat !== config.massPerSat ||
    draftConfig.powerPerSat !== config.powerPerSat;

  useEffect(() => {
    if (!appliedToast) return;
    const t = window.setTimeout(() => setAppliedToast(false), 1800);
    return () => window.clearTimeout(t);
  }, [appliedToast]);

  const constellationPattern =
    config.inclination >= 82 && config.inclination <= 98 && config.numPlanes > 1
      ? 'Walker Star'
      : config.numPlanes > 1
        ? 'Walker Delta'
        : 'Single Plane';

  const handleApplyClick = () => {
    onApplyDraft();
    setAppliedToast(true);
  };

  if (mode === 'configure') {
    return (
      <div className="flex h-full flex-col gap-3 overflow-y-auto p-3.5">
        <div className="ow-card-ai rounded-2xl p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-violet-300/12 pb-3">
            <button
              type="button"
              onClick={() => onModeChange('architect')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 hover:text-violet-100 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Architect
            </button>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
              {isDirty && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
              Configure Orbit
            </span>
          </div>

          {/* Altitude */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Altitude</span>
              <span className="ow-tabular font-semibold text-sky-400">
                {draftConfig.altitude} km
              </span>
            </div>
            <input
              type="range"
              min={300}
              max={2000}
              step={10}
              value={draftConfig.altitude}
              onChange={(e) => onDraftChange((d) => ({ ...d, altitude: Number(e.target.value) }))}
              className="ow-slider"
            />
            <div className="flex justify-between ow-tabular text-[10px] text-slate-500">
              <span>300 km</span>
              <span>2000 km</span>
            </div>
          </div>

          {/* Inclination */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Inclination</span>
              <span className="ow-tabular font-semibold text-sky-400">
                {draftConfig.inclination.toFixed(1)}°
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={98}
              step={0.5}
              value={draftConfig.inclination}
              onChange={(e) => onDraftChange((d) => ({ ...d, inclination: Number(e.target.value) }))}
              className="ow-slider"
            />
            <div className="flex justify-between ow-tabular text-[10px] text-slate-500">
              <span>0° Eq</span>
              <span>98° SSO</span>
            </div>
          </div>

          {/* Satellites */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Satellites</span>
              <span className="ow-tabular font-semibold text-violet-300">
                {draftConfig.numSats}
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={50}
              step={1}
              value={draftConfig.numSats}
              onChange={(e) => {
                const val = Number(e.target.value);
                onDraftChange((d) => ({
                  ...d,
                  numSats: val,
                  numPlanes: Math.min(d.numPlanes, val),
                }));
              }}
              className="ow-slider"
            />
          </div>

          {/* Planes */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Orbital Planes</span>
              <span className="ow-tabular font-semibold text-violet-300">
                {Math.min(draftConfig.numPlanes, draftConfig.numSats)}
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={Math.min(10, draftConfig.numSats)}
              step={1}
              value={Math.min(draftConfig.numPlanes, draftConfig.numSats)}
              onChange={(e) => onDraftChange((d) => ({ ...d, numPlanes: Number(e.target.value) }))}
              className="ow-slider"
            />
          </div>

          {/* Sensor FOV */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Sensor FOV</span>
              <span className="ow-tabular font-semibold text-amber-400">
                {draftConfig.sensorFOV}°
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={60}
              step={1}
              value={draftConfig.sensorFOV}
              onChange={(e) => onDraftChange((d) => ({ ...d, sensorFOV: Number(e.target.value) }))}
              className="ow-slider"
            />
          </div>

          {/* Mass & Power */}
          <div className="grid grid-cols-2 gap-2.5 border-t border-white/8 pt-3">
            <label className="space-y-1 text-xs">
              <span className="text-slate-400">Mass / Sat (kg)</span>
              <input
                type="number"
                min={0.5}
                max={200}
                step={0.5}
                value={draftConfig.massPerSat}
                onChange={(e) =>
                  onDraftChange((d) => ({
                    ...d,
                    massPerSat: Math.max(0.5, Number(e.target.value) || 0.5),
                  }))
                }
                className="ow-tabular w-full rounded-lg border border-white/12 bg-[#0b1126] px-2.5 py-1.5 text-xs text-slate-100 focus:border-violet-400 focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-400">Power / Sat (W)</span>
              <input
                type="number"
                min={1}
                max={200}
                step={1}
                value={draftConfig.powerPerSat}
                onChange={(e) =>
                  onDraftChange((d) => ({
                    ...d,
                    powerPerSat: Math.max(1, Number(e.target.value) || 1),
                  }))
                }
                className="ow-tabular w-full rounded-lg border border-white/12 bg-[#0b1126] px-2.5 py-1.5 text-xs text-slate-100 focus:border-violet-400 focus:outline-none"
              />
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleApplyClick}
              disabled={!isDirty && !appliedToast}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl ow-btn-violet py-2.5 text-xs font-semibold text-white disabled:opacity-55 cursor-pointer"
            >
              {appliedToast ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Parameters Applied
                </>
              ) : (
                'Apply Parameters'
              )}
            </button>
            <button
              type="button"
              onClick={onResetDraft}
              disabled={!isDirty}
              className="inline-flex items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] p-2.5 text-slate-300 transition-colors hover:bg-white/[0.08] disabled:opacity-40 cursor-pointer"
              title="Revert unsaved parameter changes"
              aria-label="Revert parameter changes"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Reference layers card */}
        <div className="ow-card rounded-2xl p-4 space-y-2.5">
          <div className="text-xs font-semibold text-slate-200">Reference Catalog Layers</div>
          <div className="divide-y divide-white/6">
            {([
              ['iss', 'ISS (Zarya)', '#f8fafc'],
              ['hubble', 'Hubble (HST)', '#06b6d4'],
              ['starlink', 'Starlink Shell-1 (10)', '#94a3b8'],
              ['debris', `Debris Cloud (${debrisCount})`, '#ef4444'],
            ] as Array<[keyof ReferenceLayerFlags, string, string]>).map(([key, label, dotColor]) => (
              <label
                key={key}
                className="flex cursor-pointer items-center justify-between py-2 text-xs text-slate-300"
              >
                <span className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-xs"
                    style={{ backgroundColor: dotColor }}
                  />
                  {label}
                </span>
                <input
                  type="checkbox"
                  checked={layers[key]}
                  onChange={() => onToggleLayer(key)}
                  className="h-4 w-4 accent-violet-500 cursor-pointer"
                />
              </label>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3.5">
      {/* CARD 1: AI Mission Architect */}
      <div className="ow-card-ai rounded-2xl p-4 space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-violet-400/35 bg-gradient-to-br from-violet-500/30 to-indigo-500/15 text-violet-200 shadow-inner">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-slate-50">
                AI Mission Architect
              </h2>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                Describe your goal in plain English to design, validate, and simulate a constellation.
              </p>
            </div>
          </div>
        </div>

        {/* Prompt Input Box with embedded Send CTA */}
        <div
          className={`relative rounded-xl border bg-[#090e20]/95 p-3 transition-all ${
            isDesigning
              ? 'border-violet-400/60 ow-ai-shimmer'
              : 'border-violet-400/24 focus-within:border-violet-400/65 focus-within:shadow-[0_0_24px_-6px_rgba(139,92,246,0.45)]'
          }`}
        >
          <textarea
            id="mission-goal"
            rows={3}
            value={goalInput}
            onChange={(e) => onGoalInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                onGenerate();
              }
            }}
            placeholder="Monitor Amazon deforestation with daily revisit"
            className="w-full resize-none bg-transparent pr-10 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <div className="mt-1 flex items-center justify-between pr-10 text-[10px] text-slate-500">
            <span>{isDesigning ? 'Synthesizing Keplerian planes…' : 'Enter to generate'}</span>
            <span className="text-violet-300/80">
              {aiMode === 'live' ? 'AI Live' : 'Deterministic Engine'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onGenerate()}
            disabled={isDesigning}
            className="absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-lg ow-btn-violet text-white disabled:opacity-60 cursor-pointer"
            aria-label="Generate mission constellation"
            title="Generate constellation (Enter)"
          >
            {isDesigning ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {designError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-950/30 p-2 text-[11px] text-red-300">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{designError}</span>
          </div>
        )}

        {/* Example Mission Chips (click immediately runs architect) */}
        <div className="space-y-2">
          <div className="text-[11px] text-slate-400">Try an example:</div>
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLE_CHIPS.map(({ label, icon: Icon, iconColor, goal }) => (
              <button
                key={label}
                type="button"
                disabled={isDesigning}
                onClick={() => {
                  onGoalInputChange(goal);
                  onGenerate(goal);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#111834] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-all hover:border-violet-400/50 hover:bg-violet-500/20 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                <Icon className={`h-3 w-3 ${iconColor}`} />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* CARD 2: Generated Mission Report */}
      <div className="ow-card flex flex-1 flex-col justify-between rounded-2xl p-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-white/8 pb-2.5">
            <h3 className="text-sm font-semibold text-slate-50">Generated Mission</h3>
            {validation.valid ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 whitespace-nowrap">
                <Check className="h-3.5 w-3.5" />
                AI-Designed &amp; Validated
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-400 whitespace-nowrap">
                <AlertTriangle className="h-3.5 w-3.5" />
                Needs Tuning
              </span>
            )}
          </div>

          {/* Engineering Key-Value Rows */}
          <div className="divide-y divide-white/6 text-xs">
            <div className="flex items-center justify-between py-2">
              <span className="flex items-center gap-2 text-slate-400">
                <Sparkles className="h-3.5 w-3.5 text-violet-300/80" />
                Constellation
              </span>
              <span className="font-medium text-slate-100">{constellationPattern}</span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="flex items-center gap-2 text-slate-400">
                <Layers className="h-3.5 w-3.5 text-sky-300/80" />
                Satellites
              </span>
              <span className="ow-tabular font-medium text-slate-100">
                {config.numSats} ({config.numPlanes} planes)
              </span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="flex items-center gap-2 text-slate-400">
                <Orbit className="h-3.5 w-3.5 text-violet-300/80" />
                Orbit
              </span>
              <span className="ow-tabular font-medium text-slate-100">
                {config.altitude} km, {config.orbitType}
              </span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="flex items-center gap-2 text-slate-400">
                <Compass className="h-3.5 w-3.5 text-sky-300/80" />
                Inclination
              </span>
              <span className="ow-tabular font-medium text-slate-100">
                {config.inclination.toFixed(1)}°
              </span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="flex items-center gap-2 text-slate-400">
                <RefreshCw className="h-3.5 w-3.5 text-amber-300/80" />
                Revisit Time
              </span>
              <span className="ow-tabular font-medium text-slate-100">
                {coverage.avgRevisitHours.toFixed(1)} h
              </span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="flex items-center gap-2 text-slate-400">
                <Globe className="h-3.5 w-3.5 text-emerald-300/80" />
                Global Coverage
              </span>
              <span className="ow-tabular font-medium text-slate-100">
                {coverage.globalCoveragePct.toFixed(1)}%
              </span>
            </div>
          </div>

          {/* Collapsible AI Reasoning */}
          {config.reasoning && (
            <div className="rounded-xl border border-violet-300/14 bg-[#0b1126]/80">
              <button
                type="button"
                onClick={() => setReasoningOpen((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-medium text-violet-200 hover:text-white cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <Sparkles className="h-3 w-3 text-violet-400" />
                  AI Design Reasoning
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                    reasoningOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {reasoningOpen && (
                <div className="border-t border-white/6 px-3 py-2 text-[11px] leading-relaxed text-slate-300/90">
                  {config.reasoning}
                  {config.adjustments && config.adjustments.length > 0 && (
                    <div className="mt-2 rounded-lg border border-amber-500/20 bg-amber-950/30 p-2 text-amber-200">
                      {config.adjustments.join(' ')}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom Primary CTA + Save */}
        <div className="mt-4 space-y-2">
          <button
            type="button"
            onClick={() => onModeChange('configure')}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl ow-btn-violet py-2.5 text-xs font-semibold text-white cursor-pointer"
          >
            <span>Customize Mission</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onSaveMission}
            className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
              saveToast
                ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
                : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            {saveToast ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <BookmarkPlus className="h-3.5 w-3.5" />
            )}
            {saveToast ?? 'Save to Library'}
          </button>
          {onViewGlobe && (
            <button
              type="button"
              onClick={onViewGlobe}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-violet-400/28 bg-violet-500/12 py-2 text-[11px] font-semibold text-violet-200 hover:bg-violet-500/20 lg:hidden cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>View on 3D Globe</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
