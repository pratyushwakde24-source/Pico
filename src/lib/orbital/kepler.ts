import type { TleRecord } from './types';

export const EARTH_RADIUS_KM = 6378.137;
export const EARTH_MU_KM3_S2 = 398600.4418;
export const EARTH_J2 = 1.08262668e-3;
export const SECONDS_PER_DAY = 86400;

/**
 * Computes exact NORAD TLE Mod-10 checksum for a 68-character line.
 */
export function computeTleChecksum(line: string): number {
  let sum = 0;
  for (let i = 0; i < Math.min(68, line.length); i++) {
    const ch = line[i];
    if (ch >= '0' && ch <= '9') {
      sum += ch.charCodeAt(0) - 48;
    } else if (ch === '-') {
      sum += 1;
    }
  }
  return sum % 10;
}

/**
 * Orbital period in minutes from altitude above Earth's equatorial surface.
 */
export function computeOrbitalPeriodMin(altitudeKm: number): number {
  const a = EARTH_RADIUS_KM + altitudeKm;
  return (2 * Math.PI * Math.sqrt((a * a * a) / EARTH_MU_KM3_S2)) / 60;
}

/**
 * Circular orbital velocity in km/s at given altitude.
 */
export function computeOrbitalVelocityKmS(altitudeKm: number): number {
  const a = EARTH_RADIUS_KM + altitudeKm;
  return Math.sqrt(EARTH_MU_KM3_S2 / a);
}

/**
 * Computes Sun-Synchronous Orbit (SSO) inclination in degrees for a circular orbit.
 */
export function computeSsoInclinationDeg(altitudeKm: number, eccentricity = 0): number {
  const a = EARTH_RADIUS_KM + altitudeKm;
  const n = Math.sqrt(EARTH_MU_KM3_S2 / (a * a * a));
  // Required nodal precession rate: 360 deg / 365.24219 days (in rad/s)
  const omegaDotSso = (2 * Math.PI) / (365.24219 * SECONDS_PER_DAY);
  const p = a * (1 - eccentricity * eccentricity);
  const cosI = (-2 * omegaDotSso * p * p) / (3 * EARTH_J2 * EARTH_RADIUS_KM * EARTH_RADIUS_KM * n);
  const clamped = Math.max(-1, Math.min(1, cosI));
  return (Math.acos(clamped) * 180) / Math.PI;
}

/**
 * Formats a Date into NORAD TLE epoch string: YYDDD.DDDDDDDD (14 chars).
 */
export function formatTleEpoch(date: Date): string {
  const year = date.getUTCFullYear() % 100;
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 1, 0, 0, 0, 0);
  const dayOfYear = (date.getTime() - startOfYear) / (SECONDS_PER_DAY * 1000) + 1;
  const yy = String(year).padStart(2, '0');
  const ddd = dayOfYear.toFixed(8).padStart(12, '0');
  return `${yy}${ddd}`;
}

export interface KeplerianParams {
  id: string;
  name: string;
  noradId: number;
  altitudeKm: number;
  inclinationDeg: number;
  eccentricity?: number;
  raanDeg: number;
  argPerigeeDeg: number;
  meanAnomalyDeg: number;
  epochDate?: Date;
  bstar?: string;
  category?: TleRecord['category'];
  planeIndex?: number;
  satIndexInPlane?: number;
  orbitColor?: string;
}

function normalizeDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

/**
 * Generates a strict 2-line NORAD TLE from Keplerian elements with valid Mod-10 checksums.
 * Allows satellite.js SGP4 propagation of custom pico-satellite constellations.
 */
export function keplerToTle(params: KeplerianParams): TleRecord {
  const {
    id,
    name,
    noradId,
    altitudeKm,
    inclinationDeg,
    eccentricity = 0.0004,
    raanDeg,
    argPerigeeDeg,
    meanAnomalyDeg,
    epochDate = new Date(Date.UTC(2026, 11, 25, 18, 0, 0)),
    bstar = ' 10000-4',
    category = 'constellation',
    planeIndex,
    satIndexInPlane,
    orbitColor = '#3b82f6',
  } = params;

  const semiMajorKm = EARTH_RADIUS_KM + altitudeKm;
  const meanMotionRevPerDay = (SECONDS_PER_DAY / (2 * Math.PI)) * Math.sqrt(EARTH_MU_KM3_S2 / Math.pow(semiMajorKm, 3));

  const satNumStr = String(noradId % 100000).padStart(5, '0');
  const epochStr = formatTleEpoch(epochDate);
  const bstarField = bstar.padStart(8, ' ').slice(0, 8);

  // Line 1 (68 chars before checksum)
  const line1Body = `1 ${satNumStr}U 26001A   ${epochStr}  .00001234  00000-0 ${bstarField} 0  999`;
  const line1 = `${line1Body}${computeTleChecksum(line1Body)}`;

  // Format eccentricity (7 digits, implied decimal point)
  const eccDigits = String(Math.min(9999999, Math.max(0, Math.round(eccentricity * 1e7)))).padStart(7, '0');
  const incStr = normalizeDeg(inclinationDeg).toFixed(4).padStart(8, ' ');
  const raanStr = normalizeDeg(raanDeg).toFixed(4).padStart(8, ' ');
  const argpStr = normalizeDeg(argPerigeeDeg).toFixed(4).padStart(8, ' ');
  const maStr = normalizeDeg(meanAnomalyDeg).toFixed(4).padStart(8, ' ');
  const mmStr = meanMotionRevPerDay.toFixed(8).padStart(11, ' ');
  const revStr = '00001';

  // Line 2 (68 chars before checksum)
  const line2Body = `2 ${satNumStr} ${incStr} ${raanStr} ${eccDigits} ${argpStr} ${maStr} ${mmStr}${revStr}`;
  const line2 = `${line2Body}${computeTleChecksum(line2Body)}`;

  return {
    id,
    name,
    noradId,
    line1,
    line2,
    category,
    planeIndex,
    satIndexInPlane,
    orbitColor,
  };
}
