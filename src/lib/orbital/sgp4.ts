import * as satellite from 'satellite.js';
import { EARTH_RADIUS_KM } from './kepler';
import type { GeodeticPoint, PropagationState, TleRecord, Vec3 } from './types';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/**
 * Converts geodetic lat/lon/alt (deg, deg, km) into Three.js sphere coordinates (R_E = 1).
 * Matches Three.js SphereGeometry UV mapping when equirectangular texture is centered at lon = 0.
 */
export function geodeticToScene(latDeg: number, lonDeg: number, altKm = 0): Vec3 {
  const r = 1 + altKm / EARTH_RADIUS_KM;
  const lat = latDeg * DEG_TO_RAD;
  const lon = lonDeg * DEG_TO_RAD;
  const cosLat = Math.cos(lat);
  return {
    x: r * cosLat * Math.cos(lon),
    y: r * Math.sin(lat),
    z: -r * cosLat * Math.sin(lon),
  };
}

/**
 * Converts ECF km coordinates to Three.js scene units (Earth radius = 1).
 * ECF has +X = lon 0, +Y = lon 90E, +Z = North Pole.
 */
export function ecfToScene(ecf: Vec3): Vec3 {
  return {
    x: ecf.x / EARTH_RADIUS_KM,
    y: ecf.z / EARTH_RADIUS_KM,
    z: -ecf.y / EARTH_RADIUS_KM,
  };
}

/**
 * Creates a cached satellite.js SatRec object from a TleRecord.
 */
export function createSatRec(tle: TleRecord): satellite.SatRec {
  return satellite.twoline2satrec(tle.line1, tle.line2);
}

/**
 * Propagates a satellite via SGP4/SDP4 to a target Date.
 * Returns ECI, ECF, geodetic coordinates, velocity magnitude, and Three.js scene position.
 */
export function propagateSgp4(satrec: satellite.SatRec, date: Date, id = ''): PropagationState {
  const result = satellite.propagate(satrec, date);
  if (
    !result ||
    !result.position ||
    typeof result.position === 'boolean' ||
    !result.velocity ||
    typeof result.velocity === 'boolean'
  ) {
    return {
      id,
      eciPosition: { x: 0, y: 0, z: 0 },
      eciVelocity: { x: 0, y: 0, z: 0 },
      ecfPosition: { x: 0, y: 0, z: 0 },
      geodetic: { lat: 0, lon: 0, alt: 0 },
      speedKmS: 0,
      scenePos: { x: 0, y: 0, z: 0 },
      valid: false,
    };
  }

  const posEci = result.position;
  const velEci = result.velocity;
  const gmst = satellite.gstime(date);
  const posEcf = satellite.eciToEcf(posEci, gmst);
  const geoGd = satellite.eciToGeodetic(posEci, gmst);

  const lat = satellite.degreesLat(geoGd.latitude);
  const lon = satellite.degreesLong(geoGd.longitude);
  const alt = geoGd.height;

  const speedKmS = Math.sqrt(
    velEci.x * velEci.x + velEci.y * velEci.y + velEci.z * velEci.z
  );

  const valid =
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Number.isFinite(alt) &&
    alt > 50 &&
    alt < 100000;

  return {
    id,
    eciPosition: { x: posEci.x, y: posEci.y, z: posEci.z },
    eciVelocity: { x: velEci.x, y: velEci.y, z: velEci.z },
    ecfPosition: { x: posEcf.x, y: posEcf.y, z: posEcf.z },
    geodetic: { lat, lon, alt },
    speedKmS,
    scenePos: ecfToScene(posEcf),
    valid,
  };
}

/**
 * Convenience wrapper taking a TleRecord directly.
 */
export function propagateTle(tle: TleRecord, date: Date): PropagationState {
  const satrec = createSatRec(tle);
  return propagateSgp4(satrec, date, tle.id);
}

/**
 * Converts ECI position at a given date to geodetic lat/lon/alt.
 */
export function eciToGeodeticPoint(eciPos: Vec3, date: Date): GeodeticPoint {
  const gmst = satellite.gstime(date);
  const gd = satellite.eciToGeodetic(eciPos, gmst);
  return {
    lat: satellite.degreesLat(gd.latitude),
    lon: satellite.degreesLong(gd.longitude),
    alt: gd.height,
  };
}

export interface OrbitSamplePoint {
  scenePos: Vec3;
  surfacePos: Vec3;
  geodetic: GeodeticPoint;
  fraction: number; // -1 to +1 relative to epoch
}

/**
 * Samples an orbit ahead and behind the current epoch using real SGP4 propagation.
 * Returns both 3D orbital track points and Earth-surface ground track points.
 */
export function getOrbitPath(
  satrec: satellite.SatRec,
  centerDate: Date,
  periodMinutes: number,
  samples = 100,
  orbitsAhead = 0.5,
  orbitsBehind = 0.5
): OrbitSamplePoint[] {
  const points: OrbitSamplePoint[] = [];
  const startMs = centerDate.getTime() - orbitsBehind * periodMinutes * 60000;
  const totalMs = (orbitsAhead + orbitsBehind) * periodMinutes * 60000;
  const centerMs = centerDate.getTime();
  const halfSpanMs = totalMs / 2 || 1;
  const gmstFixed = satellite.gstime(centerDate);

  for (let i = 0; i <= samples; i++) {
    const tMs = startMs + (i / samples) * totalMs;
    const tDate = new Date(tMs);
    const prop = satellite.propagate(satrec, tDate);
    if (!prop || !prop.position || typeof prop.position === 'boolean') continue;

    // For inertial orbital ring in ECF-aligned scene, transform with fixed GMST at centerDate
    // so closed orbital ellipse meets cleanly at current epoch
    const ringEcf = satellite.eciToEcf(prop.position, gmstFixed);
    const scenePos = ecfToScene(ringEcf);

    // True ground track accounts for Earth rotation at tDate
    const trueGmst = satellite.gstime(tDate);
    const trueGd = satellite.eciToGeodetic(prop.position, trueGmst);
    const lat = satellite.degreesLat(trueGd.latitude);
    const lon = satellite.degreesLong(trueGd.longitude);
    const alt = trueGd.height;

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    points.push({
      scenePos,
      surfacePos: geodeticToScene(lat, lon, 16), // slightly above crust to prevent z-fighting
      geodetic: { lat, lon, alt },
      fraction: (tMs - centerMs) / halfSpanMs,
    });
  }

  return points;
}

/**
 * Generates an array of geodetic ground track points over a forward time window.
 */
export function getGroundTrack(
  satrec: satellite.SatRec,
  startDate: Date,
  durationMinutes: number,
  stepMinutes = 1
): GeodeticPoint[] {
  const track: GeodeticPoint[] = [];
  const steps = Math.max(2, Math.floor(durationMinutes / stepMinutes));
  for (let i = 0; i <= steps; i++) {
    const t = new Date(startDate.getTime() + i * stepMinutes * 60000);
    const prop = propagateSgp4(satrec, t);
    if (prop.valid) {
      track.push(prop.geodetic);
    }
  }
  return track;
}

/**
 * Computes elevation angle (deg), azimuth (deg), and slant range (km) from a ground station
 * to a satellite ECF position.
 */
export function computeLookAngles(
  stationLatDeg: number,
  stationLonDeg: number,
  stationAltKm: number,
  satEcfKm: Vec3
): { azimuthDeg: number; elevationDeg: number; rangeKm: number } {
  const observerGd = {
    latitude: stationLatDeg * DEG_TO_RAD,
    longitude: stationLonDeg * DEG_TO_RAD,
    height: stationAltKm,
  };
  const look = satellite.ecfToLookAngles(observerGd, satEcfKm);
  return {
    azimuthDeg: look.azimuth * RAD_TO_DEG,
    elevationDeg: look.elevation * RAD_TO_DEG,
    rangeKm: look.rangeSat,
  };
}

/**
 * Computes approximate sub-solar unit vector in Three.js Earth-fixed scene coordinates
 * for real-time day/night terminator rendering from UTC time.
 */
export function getSunDirectionScene(date: Date): Vec3 {
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 1, 0, 0, 0, 0);
  const dayOfYear = (date.getTime() - startOfYear) / 86400000 + 1;
  // Solar declination approximation (deg)
  const declDeg = -23.44 * Math.cos(((2 * Math.PI) / 365.24) * (dayOfYear + 10));
  // Subsolar longitude from UTC hours (12:00 UTC -> 0° lon)
  const utcHours =
    date.getUTCHours() +
    date.getUTCMinutes() / 60 +
    date.getUTCSeconds() / 3600;
  const subsolarLonDeg = (12 - utcHours) * 15;
  const vec = geodeticToScene(declDeg, subsolarLonDeg, 0);
  const len = Math.sqrt(vec.x * vec.x + vec.y * vec.y + vec.z * vec.z) || 1;
  return { x: vec.x / len, y: vec.y / len, z: vec.z / len };
}

/**
 * Estimates orbital period in minutes directly from a SatRec's mean motion (rad/min).
 */
export function getSatRecPeriodMin(satrec: satellite.SatRec): number {
  const no = satrec.no; // rad/min
  if (!no || !Number.isFinite(no) || no <= 0) return 95;
  return (2 * Math.PI) / no;
}
