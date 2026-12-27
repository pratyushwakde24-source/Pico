import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ConstraintReport,
  CoverageReport,
  MissionConfig,
} from '../lib/orbital/types';

interface AnalysisViewProps {
  config: MissionConfig;
  coverage: CoverageReport;
  constraints: ConstraintReport;
}

function fmtUsd(val: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(val);
}

export default function AnalysisView({
  config,
  coverage,
  constraints,
}: AnalysisViewProps) {
  const { power, link, mass, debris, cost } = constraints;

  const costData = [
    { name: 'Launch', value: Math.round(cost.launchCostUsd / 1000), color: '#8b5cf6' },
    { name: 'Buses', value: Math.round(cost.spacecraftBusCostUsd / 1000), color: '#38bdf8' },
    { name: 'Payloads', value: Math.round(cost.payloadCostUsd / 1000), color: '#10b981' },
    { name: 'Ops (2y)', value: Math.round(cost.groundOpsCostUsd / 1000), color: '#f59e0b' },
    { name: 'Reserve', value: Math.round(cost.insuranceAndContingencyUsd / 1000), color: '#64748b' },
  ];

  return (
    <div className="h-full overflow-y-auto ow-cosmic-bg">
      <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-8 space-y-5 sm:space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-50">
              Orbital &amp; Systems Analysis
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-400">
              {config.name} · {config.numSats} satellites across {config.numPlanes} planes ·{' '}
              {config.altitude} km {config.orbitType} ({config.inclination.toFixed(1)}°)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 ow-tabular text-xs">
            <div>
              <span className="text-slate-400">Period </span>
              <span className="font-semibold text-slate-100">{constraints.orbitalPeriodMin} min</span>
            </div>
            <div>
              <span className="text-slate-400">Velocity </span>
              <span className="font-semibold text-sky-300">{constraints.orbitalVelocityKmS} km/s</span>
            </div>
            <div>
              <span className="text-slate-400">Swath </span>
              <span className="font-semibold text-amber-300">{coverage.swathWidthKm} km</span>
            </div>
          </div>
        </div>

        {/* Row 1: 24h Coverage Forecast + Latitude Bands */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="ow-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                24-Hour Coverage Accumulation (SGP4)
              </h2>
              <span className="ow-tabular text-xs font-medium text-violet-300">
                Peak {coverage.globalCoveragePct.toFixed(1)}%
              </span>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={coverage.timeline} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="analysisCovGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.55} />
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0.04} />
                    </linearGradient>
                    <linearGradient id="analysisInstGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#111730',
                      border: '1px solid rgba(139,92,246,0.35)',
                      borderRadius: 10,
                      fontSize: 12,
                      color: '#f8fafc',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="cumulativePct" name="Cumulative Global %" stroke="#a78bfa" strokeWidth={2.2} fill="url(#analysisCovGrad)" />
                  <Area type="monotone" dataKey="instantPct" name="Instantaneous Footprint %" stroke="#38bdf8" strokeWidth={1.6} fill="url(#analysisInstGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="ow-card rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">
              Latitude Band Coverage vs. Avg Revisit
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={coverage.latitudeBands} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" vertical={false} />
                  <XAxis dataKey="band" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#111730',
                      border: '1px solid rgba(139,92,246,0.35)',
                      borderRadius: 10,
                      fontSize: 12,
                      color: '#f8fafc',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="coveragePct" name="Coverage %" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="avgRevisitHours" name="Avg Revisit (h)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Row 2: Cost Breakdown Bar Chart + Subsystem Summary Cards */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="ow-card rounded-2xl p-5 space-y-3 lg:col-span-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">Cost Breakdown ($K USD)</h2>
              <span className="ow-tabular text-sm font-bold text-slate-50">{fmtUsd(cost.totalCostUsd)}</span>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={costData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `$${v}k`} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#111730',
                      border: '1px solid rgba(139,92,246,0.35)',
                      borderRadius: 10,
                      fontSize: 12,
                      color: '#f8fafc',
                    }}
                    formatter={(val) => [`$${Number(val).toLocaleString()}k`, 'Estimate']}
                  />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                    {costData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="ow-card rounded-2xl p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-slate-100">Subsystem Snapshot</h2>
            <div className="divide-y divide-white/8 ow-tabular">
              <div className="flex justify-between py-2">
                <span className="text-slate-400">Solar Array</span>
                <span className="text-slate-100">{power.solarPanelAreaM2} m² (30%)</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-400">Eclipse Fraction</span>
                <span className="text-slate-100">{(power.eclipseFraction * 100).toFixed(1)}%</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-400">Power Margin</span>
                <span className={power.marginW >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                  {power.marginW >= 0 ? '+' : ''}{power.marginW} W
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-400">S-Band Slant Range</span>
                <span className="text-slate-100">{link.slantRangeKm} km</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-400">Link Margin</span>
                <span className={link.linkMarginDb >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                  {link.linkMarginDb >= 0 ? '+' : ''}{link.linkMarginDb} dB
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-400">Mass Envelope</span>
                <span className="text-slate-100">{mass.totalKg} / {mass.limitKg} kg</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-400">Cost / Satellite</span>
                <span className="text-violet-300">{fmtUsd(cost.costPerSatUsd)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Row 3: Full 72h Conjunction Table */}
        <div className="ow-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              72-Hour Debris Conjunction Screening ({debris.catalogCount} objects)
            </h2>
            <span className="ow-tabular text-xs font-medium text-amber-400">
              Risk Score {debris.riskScore} / 100
            </span>
          </div>

          {debris.conjunctions.length === 0 ? (
            <p className="py-4 text-xs text-slate-400">
              No close approaches detected inside the 25 km screening threshold.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-white/8">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/8 bg-[#0e142c] text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Satellite</th>
                    <th className="px-4 py-2.5 font-medium">Debris Object</th>
                    <th className="px-4 py-2.5 font-medium">Miss Distance</th>
                    <th className="px-4 py-2.5 font-medium">Time to TCA</th>
                    <th className="px-4 py-2.5 font-medium">Severity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {debris.conjunctions.map((c) => (
                    <tr key={c.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5 font-medium text-slate-100">{c.satName}</td>
                      <td className="px-4 py-2.5 text-slate-300">{c.debrisName}</td>
                      <td className="ow-tabular px-4 py-2.5 font-semibold text-slate-100">
                        {c.missDistanceKm.toFixed(2)} km
                      </td>
                      <td className="ow-tabular px-4 py-2.5 text-slate-400">
                        T+{Math.floor(c.tcaMinutes / 60)}h {c.tcaMinutes % 60}m
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold capitalize ${
                            c.severity === 'critical'
                              ? 'bg-red-500/15 text-red-300'
                              : c.severity === 'moderate'
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-slate-700/60 text-slate-300'
                          }`}
                        >
                          {c.severity}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
