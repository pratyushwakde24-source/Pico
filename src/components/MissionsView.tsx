import { ArrowRight, BookmarkPlus, Check, Trash2 } from 'lucide-react';
import { PRESET_MISSIONS } from '../fixtures/presets';
import type { MissionConfig, SavedMission } from '../lib/orbital/types';

interface MissionsViewProps {
  currentConfig: MissionConfig;
  savedMissions: SavedMission[];
  saveToast?: string | null;
  onLoadMission: (config: MissionConfig) => void;
  onSaveCurrent: () => void;
  onDeleteMission: (id: string) => void;
}

export default function MissionsView({
  currentConfig,
  savedMissions,
  saveToast,
  onLoadMission,
  onSaveCurrent,
  onDeleteMission,
}: MissionsViewProps) {
  return (
    <div className="h-full overflow-y-auto ow-cosmic-bg">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10 space-y-8 sm:space-y-10">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-violet-300/12 pb-6">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-50">Saved Missions</h1>
            <p className="mt-1 text-sm text-slate-400">
              Load reference presets or return to your custom constellations stored locally in this browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onSaveCurrent}
            className="ow-btn-violet inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
          >
            {saveToast ? (
              <Check className="h-4 w-4 text-emerald-300" />
            ) : (
              <BookmarkPlus className="h-4 w-4" />
            )}
            {saveToast ?? `Save Current (${currentConfig.name})`}
          </button>
        </div>

        {/* User Saved Table */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-200">
            Your Workspace Library ({savedMissions.length})
          </h2>
          {savedMissions.length === 0 ? (
            <div className="ow-card rounded-2xl p-8 text-center text-sm text-slate-400">
              No saved missions yet. Click "Save Current" above or from the Workbench Mission tab to archive a constellation.
            </div>
          ) : (
            <div className="ow-card overflow-x-auto rounded-2xl">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-violet-300/12 bg-white/[0.03] text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Mission</th>
                    <th className="px-4 py-3 font-medium">Orbit</th>
                    <th className="px-4 py-3 font-medium">Altitude</th>
                    <th className="px-4 py-3 font-medium">Constellation</th>
                    <th className="px-4 py-3 font-medium">Coverage</th>
                    <th className="px-4 py-3 font-medium">Risk</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {savedMissions.map((m) => (
                    <tr key={m.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-100">{m.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {new Date(m.savedAt).toLocaleDateString()} · {m.payload}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-300">{m.orbitType}</td>
                      <td className="ow-tabular px-4 py-3 text-slate-300">
                        {m.altitude} km · {m.inclination.toFixed(1)}°
                      </td>
                      <td className="ow-tabular px-4 py-3 text-slate-300">
                        {m.numSats} sats / {m.numPlanes} planes
                      </td>
                      <td className="ow-tabular px-4 py-3 text-emerald-400">
                        {m.coveragePct != null ? `${m.coveragePct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="ow-tabular px-4 py-3 text-slate-300">
                        {m.riskScore != null ? `${m.riskScore}/100` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onLoadMission(m)}
                            className="inline-flex items-center gap-1 rounded-lg border border-violet-400/35 bg-violet-500/15 px-2.5 py-1 text-[11px] font-medium text-violet-200 hover:bg-violet-500/25 cursor-pointer"
                          >
                            Load <ArrowRight className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteMission(m.id)}
                            className="rounded p-1.5 text-slate-500 hover:bg-red-500/10 hover:text-red-400 cursor-pointer"
                            aria-label={`Delete ${m.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Reference Presets */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-200">Reference Mission Presets</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {PRESET_MISSIONS.map((preset) => (
              <div
                key={preset.id}
                className="ow-card flex flex-col justify-between rounded-2xl p-5"
              >
                <div>
                  <div className="text-[11px] text-slate-400">
                    {preset.tags.join(' · ')}
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold text-slate-100">
                    {preset.name}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    {preset.summary}
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-y-2 border-t border-white/8 pt-3 text-[11px] ow-tabular text-slate-300">
                    <div>
                      <span className="text-slate-500">Orbit </span>
                      {preset.config.orbitType}
                    </div>
                    <div>
                      <span className="text-slate-500">Alt </span>
                      {preset.config.altitude} km
                    </div>
                    <div>
                      <span className="text-slate-500">Sats </span>
                      {preset.config.numSats} / {preset.config.numPlanes}P
                    </div>
                    <div>
                      <span className="text-slate-500">Mass </span>
                      {preset.config.massPerSat} kg
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onLoadMission(preset.config)}
                  className="mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-violet-300/20 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-100 transition-colors hover:border-violet-400/50 hover:bg-violet-500/20 cursor-pointer"
                >
                  Open in Workbench
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
