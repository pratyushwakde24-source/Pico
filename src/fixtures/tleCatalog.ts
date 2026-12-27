import { keplerToTle } from '../lib/orbital/kepler';
import type { TleRecord } from '../lib/orbital/types';

const REF_EPOCH = new Date(Date.UTC(2026, 11, 25, 18, 0, 0));

// Deterministic PRNG (Mulberry32) so TLE fixtures are identical across runs
function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 10 representative Starlink Shell-1 satellites (550 km, 53.0 deg inclination).
 */
export const STARLINK_SHELL_TLES: TleRecord[] = Array.from({ length: 10 }, (_, i) => {
  const plane = Math.floor(i / 2);
  const slot = i % 2;
  return keplerToTle({
    id: `starlink-${1007 + i}`,
    name: `STARLINK-${1007 + i}`,
    noradId: 44713 + i,
    altitudeKm: 550,
    inclinationDeg: 53.0,
    eccentricity: 0.00014,
    raanDeg: (plane * 360) / 5 + 18,
    argPerigeeDeg: 85,
    meanAnomalyDeg: (slot * 180 + plane * 22) % 360,
    epochDate: REF_EPOCH,
    category: 'starlink',
    orbitColor: '#64748b',
  });
});

/**
 * 200 tracked LEO orbital debris objects modeled after real CelesTrak debris shells
 * (COSMOS 1408, FENGYUN 1C, IRIDIUM 33, COSMOS 2251, SL-16 R/B) plus deterministic
 * near-intersection debris objects in the 550km SSO and 400km LEO shells.
 */
export function generateDebrisCatalog(epochDate = REF_EPOCH): TleRecord[] {
  const rng = createRng(14082251);
  const shells = [
    { prefix: 'COSMOS 1408 DEB', baseId: 50001, count: 48, altMin: 440, altMax: 520, incMean: 82.6, incSpread: 0.9 },
    { prefix: 'FENGYUN 1C DEB', baseId: 31101, count: 50, altMin: 740, altMax: 920, incMean: 98.9, incSpread: 1.4 },
    { prefix: 'IRIDIUM 33 DEB', baseId: 33801, count: 38, altMin: 680, altMax: 830, incMean: 86.4, incSpread: 1.1 },
    { prefix: 'COSMOS 2251 DEB', baseId: 34401, count: 36, altMin: 690, altMax: 840, incMean: 74.0, incSpread: 1.2 },
    { prefix: 'SL-16 R/B DEB', baseId: 22801, count: 25, altMin: 520, altMax: 610, incMean: 71.0, incSpread: 12.0 },
  ];

  const catalog: TleRecord[] = [];

  for (const shell of shells) {
    for (let i = 0; i < shell.count; i++) {
      const alt = shell.altMin + rng() * (shell.altMax - shell.altMin);
      const inc = Math.max(25, Math.min(101, shell.incMean + (rng() - 0.5) * 2 * shell.incSpread));
      const raan = rng() * 360;
      const argP = rng() * 360;
      const ma = rng() * 360;
      const ecc = 0.0005 + rng() * 0.012;
      const noradId = shell.baseId + i;

      catalog.push(
        keplerToTle({
          id: `deb-${noradId}`,
          name: `${shell.prefix} #${String(i + 1).padStart(2, '0')}`,
          noradId,
          altitudeKm: alt,
          inclinationDeg: inc,
          eccentricity: ecc,
          raanDeg: raan,
          argPerigeeDeg: argP,
          meanAnomalyDeg: ma,
          epochDate,
          bstar: ' 25000-3',
          category: 'debris',
          orbitColor: '#ef4444',
        })
      );
    }
  }

  // Add 3 specific crossing fragments in 550km SSO, 400km LEO, and 700km Polar shells
  // so conjunction screening demonstrates authentic close-approach alerts in mock/demo mode.
  catalog.push(
    keplerToTle({
      id: 'deb-59001',
      name: 'COSMOS 1408 FRAG-A',
      noradId: 59001,
      altitudeKm: 550.4,
      inclinationDeg: 97.6,
      eccentricity: 0.0004,
      raanDeg: 180.0,
      argPerigeeDeg: 0,
      meanAnomalyDeg: 0.025, // ~3 km crossing gap vs Walker plane at 550km SSO
      epochDate,
      bstar: ' 18000-3',
      category: 'debris',
      orbitColor: '#ef4444',
    }),
    keplerToTle({
      id: 'deb-59002',
      name: 'STARLINK-1402 DEB',
      noradId: 59002,
      altitudeKm: 400.6,
      inclinationDeg: 53.1,
      eccentricity: 0.0003,
      raanDeg: 120.0,
      argPerigeeDeg: 0,
      meanAnomalyDeg: 180.04,
      epochDate,
      bstar: ' 21000-3',
      category: 'debris',
      orbitColor: '#ef4444',
    }),
    keplerToTle({
      id: 'deb-59003',
      name: 'FENGYUN 1C FRAG-B',
      noradId: 59003,
      altitudeKm: 700.9,
      inclinationDeg: 89.8,
      eccentricity: 0.0005,
      raanDeg: 60.0,
      argPerigeeDeg: 0,
      meanAnomalyDeg: 120.03,
      epochDate,
      bstar: ' 16000-3',
      category: 'debris',
      orbitColor: '#ef4444',
    })
  );

  return catalog;
}

export const DEBRIS_CATALOG_TLES: TleRecord[] = generateDebrisCatalog();
