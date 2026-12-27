import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { ConstraintReport, CoverageReport, MissionConfig } from '../lib/orbital/types';
import RadialGauge from './RadialGauge';

interface ConstraintDashboardProps {
  config: MissionConfig;
  coverage: CoverageReport;
  constraints: ConstraintReport;
}

function fmtUsd(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  return `$${Math.round(val / 1000)}k`;
}

function fmtUsdFull(val: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(val);
}

export default function ConstraintDashboard({
  config,
  coverage,
  constraints,
}: ConstraintDashboardProps) {
  const { power, link, mass, debris, cost, validation } = constraints;

  const powerGaugeVal = Math.max(
    0,
    Math.min(100, (power.orbitAvgGenerationW / Math.max(1, power.totalDrawW * 1.6)) * 100)
  );

  // Map link margin (-5 dB .. +25 dB) to 0..100%
  const linkBarPct = Math.max(0, Math.min(100, ((link.linkMarginDb + 5) / 30) * 100));
  const linkColor =
    link.status === 'nominal'
      ? 'bg-emerald-500'
      : link.status === 'warning'
        ? 'bg-amber-500'
        : 'bg-red-500';
  const linkTextColor =
    link.status === 'nominal'
      ? 'text-emerald-400'
      : link.status === 'warning'
        ? 'text-amber-400'
        : 'text-red-400';

  const massSegments = [
    { label: 'Payload', val: mass.payloadKg, color: 'bg-blue-500' },
    { label: 'Structure', val: mass.structureKg, color: 'bg-slate-400' },
    { label: 'Power', val: mass.powerKg, color: 'bg-amber-500' },
    { label: 'Comms', val: mass.commsKg, color: 'bg-emerald-500' },
    { label: 'ADCS', val: mass.adcsKg, color: 'bg-violet-500' },
  ];

  return (
    <div className="space-y-5 pb-6">
      {/* Validation status */}
      {!validation.valid ? (
        <div className="rounded-lg border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-200">
          <div className="flex items-center gap-2 font-semibold text-red-300">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            Design Constraint Exceeded
          </div>
          <ul className="mt-1.5 space-y-1 text-red-200/90">
            {validation.errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="flex items-center justify-between border-b border-white/8 pb-3 text-xs">
          <span className="flex items-center gap-1.5 font-medium text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Envelope Validated
          </span>
          <span className="ow-tabular text-slate-400">
            {config.numSats}/{config.numPlanes}/{config.phaseFactor ?? 1} · {constraints.orbitalPeriodMin}m period
          </span>
        </div>
      )}

      {/* Coverage summary KPIs */}
      <div className="grid grid-cols-3 gap-2">
        <div className="ow-card-subtle rounded-xl p-2.5">
          <div className="text-[11px] text-slate-400">Coverage</div>
          <div className="ow-tabular mt-1 text-lg font-semibold text-slate-100">
            {coverage.globalCoveragePct.toFixed(1)}%
          </div>
          <div className="ow-tabular text-[10px] text-slate-500">24h global</div>
        </div>
        <div className="ow-card-subtle rounded-xl p-2.5">
          <div className="text-[11px] text-slate-400">Avg Revisit</div>
          <div className="ow-tabular mt-1 text-lg font-semibold text-amber-400">
            {coverage.avgRevisitHours.toFixed(1)}h
          </div>
          <div className="ow-tabular text-[10px] text-slate-500">{coverage.swathWidthKm} km swath</div>
        </div>
        <div className="ow-card-subtle rounded-xl p-2.5">
          <div className="text-[11px] text-slate-400">Max Gap</div>
          <div className="ow-tabular mt-1 text-lg font-semibold text-slate-100">
            {coverage.maxGapHours.toFixed(1)}h
          </div>
          <div className="ow-tabular text-[10px] text-slate-500">worst cell</div>
        </div>
      </div>

      {/* Dual Radial Gauges: Power & Debris Risk */}
      <div className="ow-card-subtle grid grid-cols-2 gap-3 rounded-xl p-3">
        <RadialGauge
          value={powerGaugeVal}
          displayValue={`${power.marginW >= 0 ? '+' : ''}${power.marginW.toFixed(0)}`}
          unit="W margin"
          label="Power Budget"
          sublabel={`${power.orbitAvgGenerationW.toFixed(0)}/${power.totalDrawW.toFixed(0)}W`}
          status={power.status}
        />
        <RadialGauge
          value={debris.riskScore}
          displayValue={`${debris.riskScore}`}
          unit="/ 100 risk"
          label="Debris Risk"
          sublabel={`${debris.catalogCount} obj`}
          status={debris.status}
        />
      </div>

      {/* Link Budget Horizontal Margin Bar */}
      <div className="space-y-2 border-t border-white/8 pt-4">
        <div className="flex items-baseline justify-between">
          <h3 className="text-xs font-semibold text-slate-200">RF Link Budget (S-Band 2.4 GHz)</h3>
          <span className={`ow-tabular text-xs font-semibold ${linkTextColor}`}>
            {link.linkMarginDb >= 0 ? '+' : ''}{link.linkMarginDb.toFixed(1)} dB margin
          </span>
        </div>
        <div className="relative h-2.5 w-full overflow-hidden rounded bg-slate-800">
          <div
            className={`h-full transition-all duration-300 ${linkColor}`}
            style={{ width: `${linkBarPct}%` }}
          />
          {/* 0 dB marker at 16.6% */}
          <div
            className="absolute top-0 bottom-0 w-px bg-white/60"
            style={{ left: `${(5 / 30) * 100}%` }}
            title="0 dB threshold"
          />
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-400 ow-tabular">
          <span>FSPL {link.freeSpacePathLossDb.toFixed(1)} dB</span>
          <span>Range {link.slantRangeKm} km @ 10°</span>
          <span>{link.dataRateMbps.toFixed(1)} Mbps</span>
        </div>
      </div>

      {/* Mass Budget Stacked Bar */}
      <div className="space-y-2 border-t border-white/8 pt-4">
        <div className="flex items-baseline justify-between">
          <h3 className="text-xs font-semibold text-slate-200">Mass Budget</h3>
          <span className="ow-tabular text-xs text-slate-300">
            {mass.totalKg.toFixed(1)} / {mass.limitKg} kg class
          </span>
        </div>
        <div className="flex h-3 w-full overflow-hidden rounded bg-slate-800">
          {massSegments.map((seg) => (
            <div
              key={seg.label}
              className={`${seg.color} transition-all duration-300`}
              style={{ width: `${Math.min(100, (seg.val / Math.max(mass.limitKg, mass.totalKg)) * 100)}%` }}
              title={`${seg.label}: ${seg.val} kg`}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
          {massSegments.map((seg) => (
            <span key={seg.label} className="inline-flex items-center gap-1 ow-tabular">
              <span className={`inline-block h-2 w-2 rounded-xs ${seg.color}`} />
              {seg.label} {seg.val.toFixed(1)}
            </span>
          ))}
        </div>
      </div>

      {/* Power Eclipse Details */}
      <div className="grid grid-cols-2 gap-2 border-t border-white/8 pt-4 text-xs">
        <div>
          <span className="text-slate-400">Solar Array</span>
          <div className="ow-tabular font-medium text-slate-200">{power.solarPanelAreaM2} m² (30% eff.)</div>
        </div>
        <div>
          <span className="text-slate-400">Eclipse Fraction</span>
          <div className="ow-tabular font-medium text-slate-200">
            {(power.eclipseFraction * 100).toFixed(1)}% / orbit
          </div>
        </div>
      </div>

      {/* Conjunction Events */}
      <div className="space-y-2 border-t border-white/8 pt-4">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
            <ShieldAlert className="h-3.5 w-3.5 text-red-400" />
            Conjunction Events (72h)
          </h3>
          <span className="ow-tabular text-[11px] text-slate-400">
            {debris.criticalCount} critical · {debris.moderateCount} moderate
          </span>
        </div>

        {debris.conjunctions.length === 0 ? (
          <div className="ow-card-subtle rounded-xl p-3 text-xs text-slate-400">
            No close approaches inside 25 km screening threshold over the next 72 hours.
          </div>
        ) : (
          <div className="ow-card-subtle divide-y divide-white/8 rounded-xl">
            {debris.conjunctions.slice(0, 5).map((ev) => (
              <div key={ev.id} className="flex items-center justify-between px-3 py-2 text-xs">
                <div className="min-w-0 pr-2">
                  <div className="truncate font-medium text-slate-200">{ev.debrisName}</div>
                  <div className="truncate text-[11px] text-slate-400">
                    vs {ev.satName} · T+{Math.floor(ev.tcaMinutes / 60)}h {ev.tcaMinutes % 60}m
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div
                    className={`ow-tabular font-semibold ${
                      ev.severity === 'critical'
                        ? 'text-red-400'
                        : ev.severity === 'moderate'
                          ? 'text-amber-400'
                          : 'text-slate-300'
                    }`}
                  >
                    {ev.missDistanceKm.toFixed(2)} km
                  </div>
                  <div className="text-[10px] text-slate-500 capitalize">{ev.severity}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cost Breakdown */}
      <div className="space-y-2 border-t border-white/8 pt-4">
        <div className="flex items-baseline justify-between">
          <h3 className="text-xs font-semibold text-slate-200">Mission Cost Estimate</h3>
          <span className="ow-tabular text-lg font-semibold text-violet-300">
            {fmtUsd(cost.totalCostUsd)}
          </span>
        </div>
        <div className="divide-y divide-white/6 text-xs">
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400">Launch ({fmtUsdFull(cost.launchRatePerKg)}/kg)</span>
            <span className="ow-tabular text-slate-200">{fmtUsdFull(cost.launchCostUsd)}</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400">Spacecraft Buses ({config.numSats}×)</span>
            <span className="ow-tabular text-slate-200">{fmtUsdFull(cost.spacecraftBusCostUsd)}</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400">Payload Integration</span>
            <span className="ow-tabular text-slate-200">{fmtUsdFull(cost.payloadCostUsd)}</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400">Ground Segment & Ops (2 yr)</span>
            <span className="ow-tabular text-slate-200">{fmtUsdFull(cost.groundOpsCostUsd)}</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400">Insurance & Contingency (12%)</span>
            <span className="ow-tabular text-slate-200">{fmtUsdFull(cost.insuranceAndContingencyUsd)}</span>
          </div>
          <div className="flex justify-between pt-2 font-semibold">
            <span className="text-slate-200">Per Satellite Amortized</span>
            <span className="ow-tabular text-slate-100">{fmtUsdFull(cost.costPerSatUsd)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
