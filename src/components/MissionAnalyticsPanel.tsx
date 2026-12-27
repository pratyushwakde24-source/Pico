import { motion } from 'framer-motion';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  FileText,
  Globe,
  Info,
  Layers,
  ShieldCheck,
  TrendingUp,
  Zap,
  Weight,
  Radio,
  AlertTriangle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ConstraintReport,
  CoverageReport,
  GroundStation,
  MissionConfig,
  TleRecord,
} from '../lib/orbital/types';
import ConstraintDashboard from './ConstraintDashboard';
import CoverageMap from './CoverageMap';
import ProposalPanel from './ProposalPanel';

export type AnalyticsTab = 'overview' | 'constraints' | 'coverage' | 'proposal';

interface MissionAnalyticsPanelProps {
  activeTab: AnalyticsTab;
  onTabChange: (tab: AnalyticsTab) => void;
  config: MissionConfig;
  constellationTles: TleRecord[];
  groundStations: GroundStation[];
  coverage: CoverageReport;
  constraints: ConstraintReport;
  simTimeMs: number;
  proposalMarkdown: string;
  isGeneratingProposal: boolean;
  onRegenerateProposal: () => void;
}

function fmtCompactUsd(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  return `$${Math.round(val / 1000)}K`;
}

function HealthRing({
  percent,
  color,
  valueText,
  label,
  sublabel,
}: {
  percent: number;
  color: string;
  valueText: string;
  label: string;
  sublabel?: string;
}) {
  const size = 76;
  const stroke = 5.5;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circ * (1 - clamped / 100);

  return (
    <div className="flex flex-col items-center">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="rgba(148,163,184,0.14)"
            strokeWidth={stroke}
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeDasharray={circ}
            initial={{ strokeDashoffset: circ }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center px-1 text-center">
          <span className="ow-tabular text-[13px] font-semibold leading-none text-slate-50">
            {valueText}
          </span>
          {sublabel && (
            <span className="mt-1 text-[8.5px] leading-none text-slate-400">
              {sublabel}
            </span>
          )}
        </div>
      </div>
      <span className="mt-1.5 text-[10.5px] font-medium text-slate-300 whitespace-nowrap">
        {label}
      </span>
    </div>
  );
}

function SemiDebrisGauge({
  score,
  status,
}: {
  score: number;
  status: 'nominal' | 'warning' | 'critical';
}) {
  const clamped = Math.max(0, Math.min(100, score));
  const r = 46;
  const semiCirc = Math.PI * r;
  const offset = semiCirc * (1 - clamped / 100);
  const strokeColor =
    status === 'nominal' ? '#10b981' : status === 'warning' ? '#f59e0b' : '#ef4444';
  const labelText =
    status === 'nominal' ? 'Nominal' : status === 'warning' ? 'Marginal' : 'Critical';
  const labelColor =
    status === 'nominal'
      ? 'text-emerald-400'
      : status === 'warning'
        ? 'text-amber-400'
        : 'text-red-400';

  return (
    <div className="flex flex-col items-center justify-center pt-1">
      <div className="relative h-[64px] w-[112px]">
        <svg viewBox="0 0 112 62" className="h-full w-full overflow-visible">
          <path
            d="M 10 56 A 46 46 0 0 1 102 56"
            fill="none"
            stroke="rgba(148,163,184,0.16)"
            strokeWidth="9"
            strokeLinecap="round"
          />
          <motion.path
            d="M 10 56 A 46 46 0 0 1 102 56"
            fill="none"
            stroke={strokeColor}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={semiCirc}
            initial={{ strokeDashoffset: semiCirc }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          />
        </svg>
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center leading-none">
          <span className="ow-tabular text-lg font-bold text-slate-50">
            {score} <span className="text-xs font-normal text-slate-400">/ 100</span>
          </span>
          <span className={`mt-1 text-[11px] font-semibold ${labelColor}`}>{labelText}</span>
        </div>
      </div>
    </div>
  );
}

export default function MissionAnalyticsPanel({
  activeTab,
  onTabChange,
  config,
  constellationTles,
  groundStations,
  coverage,
  constraints,
  simTimeMs,
  proposalMarkdown,
  isGeneratingProposal,
  onRegenerateProposal,
}: MissionAnalyticsPanelProps) {
  const { power, link, mass, debris, cost, validation } = constraints;

  const tabs: Array<{ key: AnalyticsTab; label: string; icon: typeof BarChart3 }> = [
    { key: 'overview', label: 'Overview', icon: BarChart3 },
    { key: 'constraints', label: 'Constraints', icon: ShieldCheck },
    { key: 'coverage', label: 'Coverage', icon: Globe },
    { key: 'proposal', label: 'Proposal', icon: FileText },
  ];

  // Progress bar fill percentages
  const powerPct = Math.max(
    4,
    Math.min(100, (power.orbitAvgGenerationW / Math.max(1, power.totalDrawW * 1.4)) * 100)
  );
  const massPct = Math.max(4, Math.min(100, (mass.totalKg / Math.max(1, mass.limitKg)) * 100));
  const linkPct = Math.max(4, Math.min(100, ((link.linkMarginDb + 4) / 28) * 100));

  const powerRingPct = Math.max(
    8,
    Math.min(100, (power.orbitAvgGenerationW / Math.max(1, power.totalDrawW * 1.35)) * 100)
  );
  const revisitRingPct = Math.max(10, Math.min(100, 100 - (coverage.avgRevisitHours / 24) * 75));
  const gapRingPct = Math.max(12, Math.min(100, 100 - (coverage.maxGapHours / 28) * 75));

  return (
    <div className="flex h-full flex-col gap-3 p-3.5 overflow-hidden">
      {/* Pill Tab Switcher */}
      <div className="grid shrink-0 grid-cols-4 gap-1 rounded-2xl border border-violet-300/14 bg-[#0a0f22]/92 p-1">
        {tabs.map(({ key, label, icon: Icon }) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onTabChange(key)}
              className={`relative inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[10.5px] sm:text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active ? 'text-white' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="owAnalyticsTabPill"
                  transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                  className="ow-btn-violet absolute inset-0 rounded-xl"
                />
              )}
              <Icon className="relative z-10 hidden min-[380px]:inline h-3 w-3 shrink-0" />
              <span className="relative z-10">{label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Tab Body */}
      <div className="flex-1 overflow-y-auto pr-0.5 space-y-3">
        {activeTab === 'overview' && (
          <>
            {/* CARD 1: Mission Health */}
            <div className="ow-card rounded-2xl p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                  <Activity className="h-3.5 w-3.5 text-violet-400" />
                  Mission Health
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap ${
                    validation.valid
                      ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
                      : 'border-amber-500/35 bg-amber-500/12 text-amber-300'
                  }`}
                >
                  {validation.valid ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <AlertTriangle className="h-3 w-3" />
                  )}
                  {validation.valid ? 'Constraints Met' : 'Review Needed'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => onTabChange('coverage')}
                  className="rounded-xl p-0.5 transition-colors hover:bg-white/[0.04] cursor-pointer"
                  title="Open 2D coverage map"
                >
                  <HealthRing
                    percent={coverage.globalCoveragePct}
                    color="#8b5cf6"
                    valueText={`${coverage.globalCoveragePct.toFixed(1)}%`}
                    sublabel="(24h global)"
                    label="Global"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onTabChange('coverage')}
                  className="rounded-xl p-0.5 transition-colors hover:bg-white/[0.04] cursor-pointer"
                  title="Inspect revisit heatmap"
                >
                  <HealthRing
                    percent={revisitRingPct}
                    color="#38bdf8"
                    valueText={`${coverage.avgRevisitHours.toFixed(1)} h`}
                    label="Avg Revisit"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onTabChange('coverage')}
                  className="rounded-xl p-0.5 transition-colors hover:bg-white/[0.04] cursor-pointer"
                  title="Inspect max gap cells"
                >
                  <HealthRing
                    percent={gapRingPct}
                    color="#f59e0b"
                    valueText={`${coverage.maxGapHours.toFixed(1)} h`}
                    label="Max Gap"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onTabChange('constraints')}
                  className="rounded-xl p-0.5 transition-colors hover:bg-white/[0.04] cursor-pointer"
                  title="Open power & subsystem budgets"
                >
                  <HealthRing
                    percent={powerRingPct}
                    color={power.status === 'critical' ? '#ef4444' : '#10b981'}
                    valueText={`${power.marginW >= 0 ? '+' : ''}${power.marginW.toFixed(0)} W`}
                    label="Power Margin"
                  />
                </button>
              </div>
            </div>

            {/* CARD 2: Constraint Budgets */}
            <div className="ow-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                <Layers className="h-3.5 w-3.5 text-sky-400" />
                Budgets
              </div>

              <div className="space-y-3 sm:space-y-2.5 text-[11px]">
                {/* Power */}
                <div className="flex flex-col gap-1 sm:grid sm:grid-cols-[90px_1fr_auto] sm:items-center sm:gap-2.5">
                  <span className="flex items-center justify-between sm:justify-start gap-1.5 text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Zap className="h-3 w-3 text-violet-400" /> Power
                    </span>
                    <span className="sm:hidden ow-tabular text-slate-200">
                      {power.orbitAvgGenerationW.toFixed(0)} / {power.totalDrawW.toFixed(0)} W{' '}
                      <span className={power.marginW >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                        ({power.marginW >= 0 ? '+' : ''}{power.marginW.toFixed(0)} W)
                      </span>
                    </span>
                  </span>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800/90">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        power.status === 'critical' ? 'bg-red-500' : 'bg-gradient-to-r from-emerald-500 to-teal-300'
                      }`}
                      style={{ width: `${powerPct}%` }}
                    />
                  </div>
                  <span className="hidden sm:inline ow-tabular text-right text-slate-200 whitespace-nowrap">
                    {power.orbitAvgGenerationW.toFixed(0)} / {power.totalDrawW.toFixed(0)} W{' '}
                    <span className={power.marginW >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                      ({power.marginW >= 0 ? '+' : ''}{power.marginW.toFixed(0)} W)
                    </span>
                  </span>
                </div>

                {/* Mass */}
                <div className="flex flex-col gap-1 sm:grid sm:grid-cols-[90px_1fr_auto] sm:items-center sm:gap-2.5">
                  <span className="flex items-center justify-between sm:justify-start gap-1.5 text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Weight className="h-3 w-3 text-sky-400" /> Mass
                    </span>
                    <span className="sm:hidden ow-tabular text-slate-200">
                      {mass.totalKg.toFixed(1)} / {mass.limitKg.toFixed(1)} kg ({Math.round(massPct)}%)
                    </span>
                  </span>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800/90">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-blue-500 to-sky-400 transition-all duration-300"
                      style={{ width: `${massPct}%` }}
                    />
                  </div>
                  <span className="hidden sm:inline ow-tabular text-right text-slate-200 whitespace-nowrap">
                    {mass.totalKg.toFixed(1)} / {mass.limitKg.toFixed(1)} kg ({Math.round(massPct)}%)
                  </span>
                </div>

                {/* Link */}
                <div className="flex flex-col gap-1 sm:grid sm:grid-cols-[90px_1fr_auto] sm:items-center sm:gap-2.5">
                  <span className="flex items-center justify-between sm:justify-start gap-1.5 text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Radio className="h-3 w-3 text-violet-400" /> Link (S-band)
                    </span>
                    <span
                      className={`sm:hidden ow-tabular ${
                        link.status === 'critical' ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {link.linkMarginDb >= 0 ? '+' : ''}{link.linkMarginDb.toFixed(1)} dB
                    </span>
                  </span>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800/90">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        link.status === 'critical'
                          ? 'bg-red-500'
                          : 'bg-gradient-to-r from-violet-500 to-fuchsia-400'
                      }`}
                      style={{ width: `${linkPct}%` }}
                    />
                  </div>
                  <span
                    className={`hidden sm:inline ow-tabular text-right whitespace-nowrap ${
                      link.status === 'critical' ? 'text-red-400' : 'text-emerald-400'
                    }`}
                  >
                    {link.linkMarginDb >= 0 ? '+' : ''}{link.linkMarginDb.toFixed(1)} dB margin
                  </span>
                </div>
              </div>
            </div>

            {/* CARD 3: 2-Column Split (Debris Risk + Cost Estimate) */}
            <div className="grid grid-cols-1 min-[390px]:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onTabChange('constraints')}
                className="ow-card flex flex-col justify-between rounded-2xl p-3.5 text-left transition-colors hover:border-violet-400/35 cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  <ShieldCheck className="h-3.5 w-3.5 text-slate-300" />
                  Debris Risk
                </div>
                <SemiDebrisGauge score={debris.riskScore} status={debris.status} />
              </button>

              <div className="ow-card relative flex flex-col justify-between rounded-2xl p-3.5">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-100">
                  <span className="flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 text-slate-300" />
                    Cost Estimate
                  </span>
                  <button
                    type="button"
                    onClick={() => onTabChange('constraints')}
                    className="text-slate-500 hover:text-slate-200 cursor-pointer"
                    title="View itemized cost breakdown"
                    aria-label="View itemized cost breakdown"
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="py-1">
                  <div className="ow-tabular text-2xl font-bold tracking-tight text-slate-50">
                    {fmtCompactUsd(cost.totalCostUsd)}
                  </div>
                  <div className="mt-1 text-[10.5px] text-slate-400 ow-tabular">
                    ({config.numSats} sats, LEO, ops 2 yr)
                  </div>
                </div>
              </div>
            </div>

            {/* CARD 4: Coverage Forecast (24 h) — Real SGP4 cumulative timeline */}
            <div className="ow-card-ai rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                  <TrendingUp className="h-3.5 w-3.5 text-violet-400" />
                  Coverage Forecast (24 h)
                </span>
                <span className="ow-tabular inline-flex items-center gap-1 rounded-full border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-violet-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
                  {coverage.globalCoveragePct.toFixed(1)}%
                </span>
              </div>

              <div className="h-[138px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={coverage.timeline}
                    margin={{ top: 6, right: 6, left: -26, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="owCovGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.55} />
                        <stop offset="95%" stopColor="#6366f1" stopOpacity={0.04} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.08)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: '#94a3b8', fontSize: 10 }}
                      axisLine={{ stroke: 'rgba(148,163,184,0.16)' }}
                      tickLine={false}
                      interval={5}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: '#94a3b8', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `${v}%`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#111730',
                        border: '1px solid rgba(139,92,246,0.4)',
                        borderRadius: 10,
                        fontSize: 11,
                        color: '#f8fafc',
                      }}
                      formatter={(val, name) => [
                        `${Number(val).toFixed(1)}%`,
                        name === 'cumulativePct' ? 'Cumulative Coverage' : 'Instant Footprint',
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="cumulativePct"
                      stroke="#a78bfa"
                      strokeWidth={2.2}
                      fillOpacity={1}
                      fill="url(#owCovGrad)"
                      activeDot={{ r: 4.5, fill: '#c4b5fd', stroke: '#7c3aed', strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </>
        )}

        {activeTab === 'constraints' && (
          <div className="ow-card rounded-2xl p-4">
            <ConstraintDashboard
              config={config}
              coverage={coverage}
              constraints={constraints}
            />
          </div>
        )}

        {activeTab === 'coverage' && (
          <div className="ow-card rounded-2xl p-4">
            <CoverageMap
              constellationTles={constellationTles}
              groundStations={groundStations}
              coverage={coverage}
              simTimeMs={simTimeMs}
            />
          </div>
        )}

        {activeTab === 'proposal' && (
          <div className="ow-card rounded-2xl p-4">
            <ProposalPanel
              config={config}
              coverage={coverage}
              constraints={constraints}
              markdown={proposalMarkdown}
              isGenerating={isGeneratingProposal}
              onRegenerate={onRegenerateProposal}
            />
          </div>
        )}
      </div>
    </div>
  );
}
