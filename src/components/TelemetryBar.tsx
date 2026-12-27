import type {
  GroundPass,
  PropagationState,
} from '../lib/orbital/types';

interface TelemetryBarProps {
  selectedName: string;
  selectedState: PropagationState | null;
  fallbackAltitude: number;
  fallbackVelocity: number;
  orbitalPeriodMin: number;
  nextPass: GroundPass | null;
  debrisAlertCount: number;
  criticalCount: number;
  onInspectCoverage?: () => void;
  onInspectAlerts?: () => void;
}

function formatCountdown(seconds: number): string {
  if (seconds <= 0) return 'IN VIEW';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `T-${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function TelemetryBar({
  selectedName,
  selectedState,
  fallbackAltitude,
  fallbackVelocity,
  orbitalPeriodMin,
  nextPass,
  debrisAlertCount,
  criticalCount,
  onInspectCoverage,
  onInspectAlerts,
}: TelemetryBarProps) {
  const geo = selectedState?.geodetic;

  return (
    <footer className="flex min-h-9 shrink-0 items-center justify-between gap-2 sm:gap-4 border-t border-violet-300/12 bg-[#050816]/95 px-3 sm:px-4 pb-[env(safe-area-inset-bottom)] text-[10.5px] sm:text-[11px] ow-tabular">
      <div className="flex items-center gap-2.5 sm:gap-4 overflow-hidden whitespace-nowrap min-w-0">
        <span className="max-w-[115px] sm:max-w-[200px] truncate font-semibold text-violet-300">
          {selectedName || '—'}
        </span>
        <span className="hidden min-[440px]:inline text-slate-500">
          LAT{' '}
          <span className="text-slate-200">
            {geo ? `${geo.lat.toFixed(1)}°` : '—'}
          </span>
        </span>
        <span className="hidden min-[520px]:inline text-slate-500">
          LON{' '}
          <span className="text-slate-200">
            {geo ? `${geo.lon.toFixed(1)}°` : '—'}
          </span>
        </span>
        <span className="text-slate-500 shrink-0">
          ALT{' '}
          <span className="text-sky-300">
            {geo ? `${geo.alt.toFixed(0)} km` : `${fallbackAltitude} km`}
          </span>
        </span>
        <span className="hidden sm:inline text-slate-500">
          VEL{' '}
          <span className="text-slate-200">
            {selectedState
              ? `${selectedState.speedKmS.toFixed(2)} km/s`
              : `${fallbackVelocity.toFixed(2)} km/s`}
          </span>
        </span>
        <span className="hidden md:inline text-slate-500">
          PERIOD <span className="text-slate-200">{orbitalPeriodMin.toFixed(1)} min</span>
        </span>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0 whitespace-nowrap">
        <button
          type="button"
          onClick={onInspectCoverage}
          className="hidden lg:inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-slate-500 transition-colors hover:bg-white/6 hover:text-slate-200 cursor-pointer"
          title="Open 2D coverage & ground pass map"
        >
          NEXT PASS{' '}
          <span className={nextPass?.inView ? 'font-semibold text-emerald-400' : 'text-slate-200'}>
            {nextPass ? `${nextPass.stationName} ${formatCountdown(nextPass.secondsUntilAos)}` : 'Calculating'}
          </span>
        </button>
        <button
          type="button"
          onClick={onInspectAlerts}
          className={`rounded px-1.5 py-0.5 transition-colors hover:bg-white/6 cursor-pointer ${
            criticalCount > 0 ? 'font-semibold text-red-400' : 'text-slate-400 hover:text-slate-100'
          }`}
          title="Inspect 72h debris conjunction screening"
        >
          <span className="hidden sm:inline">DEBRIS ALERTS </span>
          <span className="sm:hidden">ALERTS </span>
          {debrisAlertCount}
        </button>
      </div>
    </footer>
  );
}
