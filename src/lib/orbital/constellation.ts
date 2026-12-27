import { computeSsoInclinationDeg, keplerToTle } from './kepler';
import type { MissionConfig, TleRecord } from './types';

export interface WalkerParams {
  numSats: number;
  numPlanes: number;
  altitudeKm: number;
  inclinationDeg: number;
  eccentricity?: number;
  phaseFactor?: number;
  prefix?: string;
  baseNoradId?: number;
  epochDate?: Date;
}

/**
 * Walker Delta / Walker Star constellation generator (notation: T/P/F).
 * Distributes RAAN uniformly across orbital planes and phases mean anomalies
 * according to phasing parameter F = 1 (or caller-provided F).
 */
export function generateWalkerConstellation(params: WalkerParams): TleRecord[] {
  const {
    numSats,
    numPlanes,
    altitudeKm,
    inclinationDeg,
    eccentricity = 0.0005,
    phaseFactor = 1,
    prefix = 'OW',
    baseNoradId = 90001,
    epochDate = new Date(Date.UTC(2026, 11, 25, 18, 0, 0)),
  } = params;

  const T = Math.max(1, Math.min(50, Math.round(numSats)));
  const P = Math.max(1, Math.min(T, Math.round(numPlanes)));
  const isStar = inclinationDeg >= 82 && inclinationDeg <= 98 && P > 1;
  // Walker Star distributes RAAN across 180° to minimize polar seam crowding;
  // Walker Delta distributes uniformly across 360°.
  const raanSpan = isStar ? 180 : 360;
  const F = Math.max(0, Math.min(P - 1, Math.round(phaseFactor)));

  const tles: TleRecord[] = [];
  let satCounter = 0;

  for (let p = 0; p < P; p++) {
    const baseCount = Math.floor(T / P);
    const extra = p < T % P ? 1 : 0;
    const satsInPlane = baseCount + extra;
    const raanDeg = (p * raanSpan) / P;

    for (let s = 0; s < satsInPlane; s++) {
      satCounter++;
      const meanAnomalyDeg =
        ((s * 360) / satsInPlane + (p * F * 360) / T) % 360;

      const planeLabel = `P${p + 1}`;
      const satLabel = `S${String(s + 1).padStart(2, '0')}`;
      const noradId = baseNoradId + satCounter - 1;

      tles.push(
        keplerToTle({
          id: `${prefix.toLowerCase()}-${satCounter}`,
          name: `${prefix}-${String(satCounter).padStart(2, '0')} (${planeLabel}-${satLabel})`,
          noradId,
          altitudeKm,
          inclinationDeg,
          eccentricity,
          raanDeg,
          argPerigeeDeg: 0,
          meanAnomalyDeg,
          epochDate,
          category: 'constellation',
          planeIndex: p,
          satIndexInPlane: s,
          orbitColor: '#3b82f6',
        })
      );
    }
  }

  return tles;
}

/**
 * Generates TLE array directly from a MissionConfig.
 * Honors SSO inclination calculation when orbitType === 'SSO' and inclination is unspecified.
 */
export function buildConstellationFromMission(
  config: MissionConfig,
  epochDate?: Date
): TleRecord[] {
  const inclinationDeg =
    Number.isFinite(config.inclination) && config.inclination >= 0
      ? config.inclination
      : config.orbitType === 'SSO'
        ? computeSsoInclinationDeg(config.altitude)
        : 53;

  const prefix = config.name
    .replace(/[^A-Za-z0-9 ]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.slice(0, 2).toUpperCase())
    .join('') || 'OW';

  return generateWalkerConstellation({
    numSats: config.numSats,
    numPlanes: Math.min(config.numPlanes, config.numSats),
    altitudeKm: config.altitude,
    inclinationDeg,
    eccentricity: config.eccentricity ?? 0.0004,
    phaseFactor: config.phaseFactor ?? 1,
    prefix,
    baseNoradId: 91001,
    epochDate,
  });
}
