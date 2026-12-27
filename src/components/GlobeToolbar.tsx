import {
  Crosshair,
  Layers,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Settings,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReferenceLayerFlags } from './globe/OrbitGlobe';

interface GlobeToolbarProps {
  layers: ReferenceLayerFlags;
  onToggleLayer: (key: keyof ReferenceLayerFlags) => void;
  onResetCamera: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleFullscreen: () => void;
  isFullscreen: boolean;
  onToggleConfigure: () => void;
  isConfigureOpen: boolean;
  debrisCount: number;
}

export function GlobeToolbar({
  layers,
  onToggleLayer,
  onResetCamera,
  onZoomIn,
  onZoomOut,
  onToggleFullscreen,
  isFullscreen,
  onToggleConfigure,
  isConfigureOpen,
  debrisCount,
}: GlobeToolbarProps) {
  const [layersOpen, setLayersOpen] = useState(false);
  const popRef = useRef<HTMLDivElement | null>(null);

  const activeCatalogCount = (['iss', 'hubble', 'starlink', 'debris'] as const).filter(
    (k) => layers[k]
  ).length;

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setLayersOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLayersOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <>
      {/* Right-edge floating vertical control rail */}
      <div
        ref={popRef}
        className="absolute right-3.5 top-16 z-20 flex flex-col gap-1 rounded-2xl border border-violet-300/18 bg-[#0b1024]/92 p-1.5 shadow-2xl"
      >
        <button
          type="button"
          onClick={onResetCamera}
          className="rounded-lg p-2 text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          title="Focus & reset camera"
          aria-label="Reset camera"
        >
          <Crosshair className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onZoomIn}
          className="rounded-lg p-2 text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          title="Zoom in"
          aria-label="Zoom in"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onZoomOut}
          className="rounded-lg p-2 text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          title="Zoom out"
          aria-label="Zoom out"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <div className="my-0.5 h-px bg-white/10" />
        <button
          type="button"
          onClick={() => setLayersOpen((v) => !v)}
          className={`relative rounded-lg p-2 transition-colors cursor-pointer ${
            layersOpen
              ? 'bg-violet-500/25 text-violet-200'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
          title="Toggle orbital catalog layers"
          aria-label="Toggle layers"
          aria-expanded={layersOpen}
        >
          <Layers className="h-4 w-4" />
          {activeCatalogCount > 0 && (
            <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-violet-400" />
          )}
        </button>
        <button
          type="button"
          onClick={onToggleFullscreen}
          className={`rounded-lg p-2 transition-colors cursor-pointer ${
            isFullscreen
              ? 'bg-violet-500/25 text-violet-200'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
          title={isFullscreen ? 'Exit expanded view' : 'Expand 3D globe'}
          aria-label="Toggle fullscreen"
        >
          {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={onToggleConfigure}
          className={`rounded-lg p-2 transition-colors cursor-pointer ${
            isConfigureOpen
              ? 'bg-violet-500/25 text-violet-200'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
          title={isConfigureOpen ? 'Return to AI Architect' : 'Customize constellation parameters'}
          aria-label="Configure constellation"
        >
          <Settings className="h-4 w-4" />
        </button>

        {layersOpen && (
          <div className="absolute right-full top-12 sm:top-20 mr-2.5 w-52 max-w-[calc(100vw-80px)] rounded-xl border border-violet-400/28 bg-[#0c1228]/98 p-2.5 shadow-2xl">
            {/* On mobile, expose primary globe overlays here since bottom-left list is hidden */}
            <div className="mb-2 border-b border-white/10 pb-2 sm:hidden">
              <div className="mb-1 text-[11px] font-semibold text-slate-200">Display Layers</div>
              <div className="space-y-1">
                {([
                  ['orbits', 'Orbits', 'accent-violet-500'],
                  ['swaths', 'Coverage Swaths', 'accent-emerald-500'],
                  ['groundTracks', 'Ground Track', 'accent-sky-500'],
                  ['groundStations', 'Ground Stations', 'accent-violet-500'],
                ] as Array<[keyof ReferenceLayerFlags, string, string]>).map(([key, label, accent]) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center justify-between rounded px-1.5 py-1 text-[11px] text-slate-300 hover:bg-white/5"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={layers[key]}
                      onChange={() => onToggleLayer(key)}
                      className={`h-3.5 w-3.5 ${accent} cursor-pointer`}
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="mb-1.5 text-[11px] font-semibold text-slate-200">Catalog Layers</div>
            <div className="space-y-1">
              {([
                ['iss', 'ISS (Zarya)', '#f8fafc'],
                ['hubble', 'Hubble (HST)', '#06b6d4'],
                ['starlink', 'Starlink Shell-1', '#94a3b8'],
                ['debris', `Debris (${debrisCount})`, '#ef4444'],
              ] as Array<[keyof ReferenceLayerFlags, string, string]>).map(([key, label, color]) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center justify-between rounded px-1.5 py-1 text-[11px] text-slate-300 hover:bg-white/5"
                >
                  <span className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: color }} />
                    {label}
                  </span>
                  <input
                    type="checkbox"
                    checked={layers[key]}
                    onChange={() => onToggleLayer(key)}
                    className="h-3.5 w-3.5 accent-violet-500 cursor-pointer"
                  />
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom-left compact layer visibility checkboxes */}
      <div className="absolute bottom-4 left-4 z-20 hidden sm:flex flex-col gap-1.5 text-xs">
        {([
          ['orbits', 'Orbits', 'accent-violet-500'],
          ['swaths', 'Coverage', 'accent-emerald-500'],
          ['groundTracks', 'Ground Track', 'accent-sky-500'],
          ['groundStations', 'Ground Stations', 'accent-violet-500'],
        ] as Array<[keyof ReferenceLayerFlags, string, string]>).map(([key, label, accent]) => (
          <label
            key={key}
            className="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-slate-200 drop-shadow"
          >
            <input
              type="checkbox"
              checked={layers[key]}
              onChange={() => onToggleLayer(key)}
              className={`h-3.5 w-3.5 rounded ${accent} cursor-pointer`}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </>
  );
}

interface SimulationControlsProps {
  isPlaying: boolean;
  onTogglePlay: () => void;
  timeWarp: number;
  onChangeWarp: (warp: number) => void;
  onResetCamera: () => void;
}

const WARP_STEPS = [1, 10, 30, 120, 600];

export function SimulationControls({
  isPlaying,
  onTogglePlay,
  timeWarp,
  onChangeWarp,
  onResetCamera,
}: SimulationControlsProps) {
  const stepIdx = Math.max(0, WARP_STEPS.indexOf(timeWarp));

  return (
    <div className="absolute bottom-3 sm:bottom-3.5 left-1/2 z-20 max-w-[calc(100%-20px)] -translate-x-1/2 rounded-2xl border border-violet-300/16 bg-[#0b1022]/94 px-2.5 py-1.5 sm:px-3.5 sm:py-2 shadow-2xl">
      <div className="flex items-center gap-1 sm:gap-2">
        <button
          type="button"
          onClick={onTogglePlay}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ow-btn-violet text-white transition-all cursor-pointer"
          aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
        >
          {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
        </button>

        <div className="flex items-center gap-0.5 sm:gap-1">
          {WARP_STEPS.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => onChangeWarp(w)}
              className={`ow-tabular rounded-lg px-1.5 sm:px-2 py-1 text-[10.5px] sm:text-[11px] font-semibold transition-all cursor-pointer ${
                timeWarp === w
                  ? 'ow-btn-violet text-white'
                  : 'text-slate-400 hover:bg-white/6 hover:text-slate-100'
              }`}
            >
              {w}×
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onResetCamera}
          className="ml-0.5 shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/8 hover:text-slate-100 cursor-pointer"
          title="Reset camera view"
          aria-label="Reset camera"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Subtle interactive speed scrubber rail */}
      <div className="mt-1.5 flex items-center gap-1.5 px-1">
        <div className="relative h-1 w-full rounded-full bg-white/12">
          <div
            className="h-full rounded-full bg-gradient-to-r from-violet-500 to-sky-400 transition-all duration-150"
            style={{ width: `${(stepIdx / (WARP_STEPS.length - 1)) * 100}%` }}
          />
          <input
            type="range"
            min={0}
            max={WARP_STEPS.length - 1}
            step={1}
            value={stepIdx}
            onChange={(e) => onChangeWarp(WARP_STEPS[Number(e.target.value)])}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            aria-label="Simulation speed scrubber"
          />
        </div>
      </div>
    </div>
  );
}
