import { EARTH_RADIUS_KM } from './kepler';
import { createSatRec, propagateSgp4 } from './sgp4';
import type {
  CoverageCell,
  CoverageReport,
  CoverageTimePoint,
  LatitudeBandCoverage,
  TleRecord,
} from './types';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/**
 * Computes Earth central half-angle (radians) of a conical nadir sensor FOV.
 * Clamped to the geometric horizon angle when FOV exceeds the limb of Earth.
 */
export function computeSwathHalfAngleRad(
  altitudeKm: number,
  sensorFovDeg: number
): number {
  const rRatio = (EARTH_RADIUS_KM + altitudeKm) / EARTH_RADIUS_KM;
  const maxHalfAngle = Math.acos(1 / rRatio); // geometric horizon
  const eta = (Math.max(2, Math.min(120, sensorFovDeg)) / 2) * DEG_TO_RAD;
  const sinGamma = rRatio * Math.sin(eta);
  if (sinGamma >= 1) {
    return maxHalfAngle;
  }
  const lambda = Math.asin(sinGamma) - eta;
  return Math.max(0.01, Math.min(maxHalfAngle, lambda));
}

/**
 * Computes full ground swath width in km for a conical sensor at given altitude.
 */
export function computeSwathWidthKm(
  altitudeKm: number,
  sensorFovDeg: number
): number {
  const halfAngle = computeSwathHalfAngleRad(altitudeKm, sensorFovDeg);
  return 2 * EARTH_RADIUS_KM * halfAngle;
}

export interface CoverageOptions {
  durationHours?: number;
  sampleStepSec?: number;
  cellSizeDeg?: number;
  startDate?: Date;
}

/**
 * Simulates constellation coverage over a time window (default 24h) using real SGP4 propagation.
 * Returns global coverage %, average revisit time, max gap, latitude band breakdown,
 * and a lat/lon cell grid for the 2D coverage heatmap.
 */
export function computeCoverage(
  tles: TleRecord[],
  altitudeKm: number,
  sensorFovDeg: number,
  options: CoverageOptions = {}
): CoverageReport {
  const {
    durationHours = 24,
    sampleStepSec = 240,
    cellSizeDeg = 10,
    startDate = new Date(Date.UTC(2026, 11, 25, 18, 0, 0)),
  } = options;

  const swathHalfAngleRad = computeSwathHalfAngleRad(altitudeKm, sensorFovDeg);
  const cosSwath = Math.cos(swathHalfAngleRad);
  const swathWidthKm = 2 * EARTH_RADIUS_KM * swathHalfAngleRad;
  const swathHalfAngleDeg = swathHalfAngleRad * RAD_TO_DEG;

  // Build grid centers (-85 to +85 latitude so poles are well represented)
  const lats: number[] = [];
  for (let lat = -85 + cellSizeDeg / 2; lat <= 85; lat += cellSizeDeg) {
    lats.push(lat);
  }
  const lons: number[] = [];
  for (let lon = -180 + cellSizeDeg / 2; lon < 180; lon += cellSizeDeg) {
    lons.push(lon);
  }

  const gridRows = lats.length;
  const gridCols = lons.length;
  const numCells = gridRows * gridCols;

  // Precompute unit ECF vectors and latitude area weights (cos(lat))
  const cellX = new Float64Array(numCells);
  const cellY = new Float64Array(numCells);
  const cellZ = new Float64Array(numCells);
  const cellWeight = new Float64Array(numCells);

  for (let r = 0; r < gridRows; r++) {
    const latRad = lats[r] * DEG_TO_RAD;
    const cosLat = Math.cos(latRad);
    const sinLat = Math.sin(latRad);
    for (let c = 0; c < gridCols; c++) {
      const idx = r * gridCols + c;
      const lonRad = lons[c] * DEG_TO_RAD;
      cellX[idx] = cosLat * Math.cos(lonRad);
      cellY[idx] = cosLat * Math.sin(lonRad);
      cellZ[idx] = sinLat;
      cellWeight[idx] = Math.max(0.05, cosLat);
    }
  }

  // Tracking arrays per cell
  const coveredSteps = new Uint16Array(numCells);
  const passCount = new Uint16Array(numCells);
  const lastCoveredStep = new Int32Array(numCells).fill(-1);
  const maxGapSteps = new Uint16Array(numCells);
  const wasCoveredPrev = new Uint8Array(numCells);
  const totalGapSteps = new Float64Array(numCells);
  const gapEvents = new Uint16Array(numCells);

  const satrecs = tles.map((t) => ({ id: t.id, satrec: createSatRec(t) }));
  const totalDurationSec = durationHours * 3600;
  const numSteps = Math.max(1, Math.floor(totalDurationSec / sampleStepSec));

  // Sample satellite unit ECF positions at each timestep
  const satX = new Float64Array(satrecs.length);
  const satY = new Float64Array(satrecs.length);
  const satZ = new Float64Array(satrecs.length);
  const satValid = new Uint8Array(satrecs.length);

  // Track cumulative area-weighted coverage timeline for the 24h forecast chart
  let totalAreaWeight = 0;
  for (let idx = 0; idx < numCells; idx++) totalAreaWeight += cellWeight[idx];
  const everSeenWeight = { value: 0 };
  const timeline: CoverageTimePoint[] = [];
  const timelineSampleEvery = Math.max(1, Math.round(numSteps / 24));

  for (let step = 0; step < numSteps; step++) {
    const tDate = new Date(startDate.getTime() + step * sampleStepSec * 1000);
    let activeSats = 0;
    for (let s = 0; s < satrecs.length; s++) {
      const prop = propagateSgp4(satrecs[s].satrec, tDate, satrecs[s].id);
      if (prop.valid) {
        const px = prop.ecfPosition.x;
        const py = prop.ecfPosition.y;
        const pz = prop.ecfPosition.z;
        const invLen = 1 / (Math.sqrt(px * px + py * py + pz * pz) || 1);
        satX[activeSats] = px * invLen;
        satY[activeSats] = py * invLen;
        satZ[activeSats] = pz * invLen;
        satValid[activeSats] = 1;
        activeSats++;
      }
    }

    let stepInstantWeight = 0;
    for (let idx = 0; idx < numCells; idx++) {
      const cx = cellX[idx];
      const cy = cellY[idx];
      const cz = cellZ[idx];
      let hit = false;
      for (let s = 0; s < activeSats; s++) {
        const dot = cx * satX[s] + cy * satY[s] + cz * satZ[s];
        if (dot >= cosSwath) {
          hit = true;
          break;
        }
      }

      if (hit) {
        stepInstantWeight += cellWeight[idx];
        if (passCount[idx] === 0) {
          everSeenWeight.value += cellWeight[idx];
        }
        coveredSteps[idx]++;
        if (wasCoveredPrev[idx] === 0) {
          passCount[idx]++;
          if (lastCoveredStep[idx] >= 0) {
            const gap = step - lastCoveredStep[idx];
            if (gap > maxGapSteps[idx]) maxGapSteps[idx] = gap;
            totalGapSteps[idx] += gap;
            gapEvents[idx]++;
          } else {
            // Initial wait before first pass
            if (step > maxGapSteps[idx]) maxGapSteps[idx] = step;
          }
        }
        lastCoveredStep[idx] = step;
        wasCoveredPrev[idx] = 1;
      } else {
        wasCoveredPrev[idx] = 0;
      }
    }

    if (step === 0 || step === numSteps - 1 || step % timelineSampleEvery === 0) {
      const hour = Number((((step + 1) * sampleStepSec) / 3600).toFixed(1));
      timeline.push({
        hour: step === 0 ? 0 : Math.min(durationHours, Math.round(hour)),
        label: `${step === 0 ? 0 : Math.min(durationHours, Math.round(hour))} h`,
        cumulativePct: Number(
          (totalAreaWeight > 0 ? (everSeenWeight.value / totalAreaWeight) * 100 : 0).toFixed(1)
        ),
        instantPct: Number(
          (totalAreaWeight > 0 ? (stepInstantWeight / totalAreaWeight) * 100 : 0).toFixed(1)
        ),
      });
    }
  }

  // Finalize cell metrics
  const cells: CoverageCell[] = [];
  let weightedCoveredSum = 0;
  let totalWeight = 0;
  let weightedRevisitSum = 0;
  let revisitWeightSum = 0;
  let globalMaxGapHours = 0;

  const bandDefs = [
    { band: '60°–85° S', min: -90, max: -60 },
    { band: '30°–60° S', min: -60, max: -30 },
    { band: '30° S–30° N', min: -30, max: 30 },
    { band: '30°–60° N', min: 30, max: 60 },
    { band: '60°–85° N', min: 60, max: 90 },
  ];
  const bandAgg = bandDefs.map((b) => ({
    ...b,
    coveredCount: 0,
    revisitSum: 0,
    cellCount: 0,
  }));

  for (let r = 0; r < gridRows; r++) {
    const lat = lats[r];
    for (let c = 0; c < gridCols; c++) {
      const idx = r * gridCols + c;
      const lon = lons[c];
      const w = cellWeight[idx];
      totalWeight += w;

      const trailingGap =
        lastCoveredStep[idx] >= 0
          ? numSteps - 1 - lastCoveredStep[idx]
          : numSteps;
      if (trailingGap > maxGapSteps[idx]) maxGapSteps[idx] = trailingGap;

      const everCovered = passCount[idx] > 0;
      const covPct = Math.min(100, (coveredSteps[idx] / numSteps) * 100);
      const cellMaxGapHours = (maxGapSteps[idx] * sampleStepSec) / 3600;

      let revisitHours: number;
      if (gapEvents[idx] > 0) {
        revisitHours = (totalGapSteps[idx] / gapEvents[idx] * sampleStepSec) / 3600;
      } else if (everCovered) {
        revisitHours = Math.max(durationHours / Math.max(1, passCount[idx]), cellMaxGapHours);
      } else {
        revisitHours = durationHours;
      }
      revisitHours = Math.min(durationHours, Math.max(0.05, revisitHours));

      if (everCovered) {
        weightedCoveredSum += w;
        weightedRevisitSum += w * revisitHours;
        revisitWeightSum += w;
      }
      if (cellMaxGapHours > globalMaxGapHours) {
        globalMaxGapHours = cellMaxGapHours;
      }

      const lastPassMinutesAgo =
        lastCoveredStep[idx] >= 0
          ? ((numSteps - 1 - lastCoveredStep[idx]) * sampleStepSec) / 60
          : durationHours * 60;

      cells.push({
        lat,
        lon,
        revisitHours: Number(revisitHours.toFixed(2)),
        coveragePct: Number(covPct.toFixed(2)),
        passCount: passCount[idx],
        lastPassMinutesAgo: Math.round(lastPassMinutesAgo),
      });

      for (const b of bandAgg) {
        if (lat >= b.min && lat < b.max) {
          if (everCovered) b.coveredCount++;
          b.revisitSum += revisitHours;
          b.cellCount++;
          break;
        }
      }
    }
  }

  const globalCoveragePct =
    totalWeight > 0 ? (weightedCoveredSum / totalWeight) * 100 : 0;
  const avgRevisitHours =
    revisitWeightSum > 0 ? weightedRevisitSum / revisitWeightSum : durationHours;

  const latitudeBands: LatitudeBandCoverage[] = bandAgg.map((b) => ({
    band: b.band,
    latCenter: (b.min + b.max) / 2,
    coveragePct:
      b.cellCount > 0 ? Number(((b.coveredCount / b.cellCount) * 100).toFixed(1)) : 0,
    avgRevisitHours:
      b.cellCount > 0 ? Number((b.revisitSum / b.cellCount).toFixed(2)) : durationHours,
  }));

  return {
    globalCoveragePct: Number(globalCoveragePct.toFixed(1)),
    avgRevisitHours: Number(avgRevisitHours.toFixed(2)),
    maxGapHours: Number(Math.min(durationHours, globalMaxGapHours).toFixed(2)),
    swathWidthKm: Math.round(swathWidthKm),
    swathHalfAngleDeg: Number(swathHalfAngleDeg.toFixed(2)),
    simDurationHours: durationHours,
    sampleStepSec,
    cells,
    gridRows,
    gridCols,
    cellSizeDeg,
    latitudeBands,
    timeline,
  };
}
