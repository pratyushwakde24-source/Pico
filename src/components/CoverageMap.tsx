import { geoEquirectangular, geoGraticule10, geoPath } from 'd3-geo';
import { useEffect, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { feature } from 'topojson-client';
import countries110m from 'world-atlas/countries-110m.json';
import { createSatRec, getGroundTrack, propagateSgp4 } from '../lib/orbital/sgp4';
import type {
  CoverageCell,
  CoverageReport,
  GroundStation,
  TleRecord,
} from '../lib/orbital/types';

interface CoverageMapProps {
  constellationTles: TleRecord[];
  groundStations: GroundStation[];
  coverage: CoverageReport;
  simTimeMs: number;
}

function revisitColor(hours: number): string {
  if (hours < 6) return 'rgba(16, 185, 129, 0.42)'; // emerald
  if (hours <= 12) return 'rgba(245, 158, 11, 0.42)'; // amber
  return 'rgba(239, 68, 68, 0.36)'; // red
}

function bandBarColor(pct: number): string {
  if (pct >= 80) return '#10b981';
  if (pct >= 50) return '#f59e0b';
  return '#3b82f6';
}

export default function CoverageMap({
  constellationTles,
  groundStations,
  coverage,
  simTimeMs,
}: CoverageMapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [heatmapMode, setHeatmapMode] = useState(true);
  const [selectedCell, setSelectedCell] = useState<CoverageCell | null>(null);

  const width = 720;
  const height = 360;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const projection = geoEquirectangular()
      .translate([width / 2, height / 2])
      .scale(width / (2 * Math.PI));
    const path = geoPath(projection, ctx);

    // Background ocean
    ctx.fillStyle = '#050b16';
    ctx.fillRect(0, 0, width, height);

    // Graticule
    ctx.beginPath();
    path(geoGraticule10());
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 0.6;
    ctx.stroke();

    // Heatmap overlay (revisit time per cell)
    if (heatmapMode) {
      const half = coverage.cellSizeDeg / 2;
      for (const cell of coverage.cells) {
        const tl = projection([cell.lon - half, cell.lat + half]);
        const br = projection([cell.lon + half, cell.lat - half]);
        if (!tl || !br) continue;
        ctx.fillStyle = revisitColor(cell.revisitHours);
        ctx.fillRect(tl[0], tl[1], Math.max(1, br[0] - tl[0] - 0.5), Math.max(1, br[1] - tl[1] - 0.5));
      }
    }

    // World coastlines
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const topo = countries110m as any;
    const land = feature(topo, topo.objects.countries);
    ctx.beginPath();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    path(land as any);
    ctx.fillStyle = heatmapMode ? 'rgba(15, 23, 42, 0.25)' : 'rgba(30, 41, 59, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Highlight selected cell
    if (selectedCell) {
      const half = coverage.cellSizeDeg / 2;
      const tl = projection([selectedCell.lon - half, selectedCell.lat + half]);
      const br = projection([selectedCell.lon + half, selectedCell.lat - half]);
      if (tl && br) {
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2;
        ctx.strokeRect(tl[0], tl[1], br[0] - tl[0], br[1] - tl[1]);
      }
    }

    // Satellite ground tracks (sample up to 12 sats for clarity)
    const now = new Date(simTimeMs);
    const trackSubset = constellationTles.slice(0, 12);
    for (const tle of trackSubset) {
      const satrec = createSatRec(tle);
      const pts = getGroundTrack(satrec, now, 95, 2.5);
      ctx.beginPath();
      let penDown = false;
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        const proj = projection([pt.lon, pt.lat]);
        if (!proj) continue;
        if (i > 0 && Math.abs(pt.lon - pts[i - 1].lon) > 120) {
          penDown = false;
        }
        if (!penDown) {
          ctx.moveTo(proj[0], proj[1]);
          penDown = true;
        } else {
          ctx.lineTo(proj[0], proj[1]);
        }
      }
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.52)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    // Live satellite dots + amber coverage swath circles
    const swathRadiusPx = Math.max(8, (coverage.swathHalfAngleDeg / 180) * height);
    for (const tle of constellationTles) {
      const satrec = createSatRec(tle);
      const state = propagateSgp4(satrec, now, tle.id);
      if (!state.valid) continue;
      const proj = projection([state.geodetic.lon, state.geodetic.lat]);
      if (!proj) continue;

      ctx.beginPath();
      ctx.arc(proj[0], proj[1], swathRadiusPx, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.48)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(proj[0], proj[1], 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#60a5fa';
      ctx.fill();
      ctx.strokeStyle = '#030712';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Ground station markers
    for (const st of groundStations) {
      const proj = projection([st.lon, st.lat]);
      if (!proj) continue;
      ctx.beginPath();
      ctx.moveTo(proj[0], proj[1] - 4);
      ctx.lineTo(proj[0] + 3.5, proj[1] + 3);
      ctx.lineTo(proj[0] - 3.5, proj[1] + 3);
      ctx.closePath();
      ctx.fillStyle = '#10b981';
      ctx.fill();
    }
  }, [constellationTles, groundStations, coverage, simTimeMs, heatmapMode, selectedCell]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * width;
    const y = ((e.clientY - rect.top) / rect.height) * height;
    const projection = geoEquirectangular()
      .translate([width / 2, height / 2])
      .scale(width / (2 * Math.PI));
    const coords = projection.invert?.([x, y]);
    if (!coords) return;
    const [lon, lat] = coords;
    const half = coverage.cellSizeDeg / 2;
    const match = coverage.cells.find(
      (c) =>
        lat >= c.lat - half &&
        lat < c.lat + half &&
        lon >= c.lon - half &&
        lon < c.lon + half
    );
    if (match) setSelectedCell(match);
  };

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-xs font-semibold text-slate-200">2D Coverage & Revisit Heatmap</h3>
          <p className="text-[11px] text-slate-400">Click any grid cell to inspect local revisit stats</p>
        </div>
        <button
          type="button"
          onClick={() => setHeatmapMode((v) => !v)}
          className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            heatmapMode
              ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
              : 'border-white/10 bg-slate-900 text-slate-400 hover:text-slate-200'
          }`}
        >
          {heatmapMode ? 'Heatmap On' : 'Heatmap Off'}
        </button>
      </div>

      {/* Canvas Map */}
      <div className="overflow-hidden rounded-lg border border-white/10 bg-[#050b16]">
        <canvas
          ref={canvasRef}
          width={width}
          height={height}
          onClick={handleCanvasClick}
          className="block w-full cursor-crosshair"
        />
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500/60" /> &lt;6h
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-amber-500/60" /> 6–12h
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-red-500/60" /> &gt;12h
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-blue-400" /> Sat
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 bg-emerald-400" /> Station
          </span>
        </div>
      </div>

      {/* Selected Cell Readout */}
      {selectedCell ? (
        <div className="ow-card-subtle rounded-xl p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-200">
              Cell {selectedCell.lat.toFixed(1)}°, {selectedCell.lon.toFixed(1)}°
            </span>
            <button
              type="button"
              onClick={() => setSelectedCell(null)}
              className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Clear
            </button>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2 ow-tabular">
            <div>
              <div className="text-[10px] text-slate-400">Revisit Time</div>
              <div className="font-semibold text-amber-400">{selectedCell.revisitHours.toFixed(2)} h</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Coverage %</div>
              <div className="font-semibold text-emerald-400">{selectedCell.coveragePct.toFixed(1)}%</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">24h Passes</div>
              <div className="font-semibold text-slate-200">{selectedCell.passCount}</div>
            </div>
          </div>
          <div className="mt-1.5 text-[11px] text-slate-500 ow-tabular">
            Last pass: {selectedCell.lastPassMinutesAgo} min before horizon end
          </div>
        </div>
      ) : (
        <div className="ow-card-subtle grid grid-cols-3 gap-2 rounded-xl p-2.5 text-xs ow-tabular">
          <div>
            <div className="text-[10px] text-slate-400">Global</div>
            <div className="font-semibold text-slate-100">{coverage.globalCoveragePct.toFixed(1)}%</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">Avg Revisit</div>
            <div className="font-semibold text-amber-400">{coverage.avgRevisitHours.toFixed(2)}h</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">Swath</div>
            <div className="font-semibold text-blue-400">{coverage.swathWidthKm} km</div>
          </div>
        </div>
      )}

      {/* Latitude Band Bar Chart */}
      <div className="space-y-2 border-t border-white/8 pt-4">
        <h3 className="text-xs font-semibold text-slate-200">Coverage % by Latitude Band</h3>
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={coverage.latitudeBands} margin={{ top: 8, right: 6, left: -24, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" vertical={false} />
              <XAxis
                dataKey="band"
                tick={{ fill: '#94a3b8', fontSize: 10 }}
                axisLine={{ stroke: 'rgba(148,163,184,0.2)' }}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fill: '#94a3b8', fontSize: 10 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0b1022',
                  border: '1px solid rgba(167,139,250,0.28)',
                  borderRadius: 10,
                  fontSize: 12,
                  color: '#e2e8f0',
                }}
                formatter={(val) => [`${Number(val).toFixed(1)}%`, 'Coverage']}
              />
              <Bar dataKey="coveragePct" radius={[3, 3, 0, 0]}>
                {coverage.latitudeBands.map((entry, idx) => (
                  <Cell key={idx} fill={bandBarColor(entry.coveragePct)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
