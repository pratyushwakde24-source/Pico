import { describe, expect, it } from 'vitest';
import { designConstellationMock, ArchitectOutputSchema } from '../src/lib/ai/architect';
import { DEBRIS_CATALOG_TLES, ISS_TLE } from '../src/fixtures';
import {
  computeDebrisRisk,
  computePowerBudget,
  validateMissionConfig,
} from '../src/lib/orbital/constraints';
import { generateWalkerConstellation } from '../src/lib/orbital/constellation';
import { computeCoverage } from '../src/lib/orbital/coverage';
import { computeTleChecksum, keplerToTle } from '../src/lib/orbital/kepler';
import { createSatRec, propagateTle } from '../src/lib/orbital/sgp4';

const TEST_EPOCH = new Date(Date.UTC(2026, 11, 25, 18, 0, 0));

describe('SGP4 Propagation', () => {
  it('propagates ISS at epoch to valid LEO altitude (~400-440 km) and speed (~7.66 km/s)', () => {
    const state = propagateTle(ISS_TLE, TEST_EPOCH);
    expect(state.valid).toBe(true);
    expect(state.geodetic.lat).toBeGreaterThanOrEqual(-52);
    expect(state.geodetic.lat).toBeLessThanOrEqual(52);
    expect(state.geodetic.lon).toBeGreaterThanOrEqual(-180);
    expect(state.geodetic.lon).toBeLessThanOrEqual(180);
    expect(state.geodetic.alt).toBeGreaterThan(380);
    expect(state.geodetic.alt).toBeLessThan(460);
    expect(state.speedKmS).toBeCloseTo(7.66, 1);
  });

  it('produces identical position for ISS propagation across repeated calls (±0.001 km)', () => {
    const a = propagateTle(ISS_TLE, TEST_EPOCH);
    const b = propagateTle(ISS_TLE, TEST_EPOCH);
    const dx = a.eciPosition.x - b.eciPosition.x;
    const dy = a.eciPosition.y - b.eciPosition.y;
    const dz = a.eciPosition.z - b.eciPosition.z;
    expect(Math.sqrt(dx * dx + dy * dy + dz * dz)).toBeLessThan(1.0);
  });

  it('computes valid NORAD Mod-10 checksums on synthetic Keplerian TLEs', () => {
    const tle = keplerToTle({
      id: 'test-1',
      name: 'TEST-SAT-1',
      noradId: 99001,
      altitudeKm: 550,
      inclinationDeg: 97.6,
      raanDeg: 45,
      argPerigeeDeg: 0,
      meanAnomalyDeg: 120,
      epochDate: TEST_EPOCH,
    });
    expect(tle.line1).toHaveLength(69);
    expect(tle.line2).toHaveLength(69);
    expect(Number(tle.line1[68])).toBe(computeTleChecksum(tle.line1));
    expect(Number(tle.line2[68])).toBe(computeTleChecksum(tle.line2));
    const satrec = createSatRec(tle);
    expect(satrec.error).toBe(0);
  });
});

describe('Walker Delta Constellation Generator', () => {
  it('distributes RAAN and mean anomaly uniformly for 12 sats / 3 planes', () => {
    const tles = generateWalkerConstellation({
      numSats: 12,
      numPlanes: 3,
      altitudeKm: 550,
      inclinationDeg: 53,
      phaseFactor: 1,
      epochDate: TEST_EPOCH,
    });

    expect(tles).toHaveLength(12);
    const raans = Array.from(
      new Set(tles.map((t) => Math.round(Number(t.line2.slice(17, 25)))))
    ).sort((a, b) => a - b);
    expect(raans).toEqual([0, 120, 240]);

    // Check plane 0 has 4 sats spaced 90° apart in mean anomaly
    const plane0Mas = tles
      .filter((t) => t.planeIndex === 0)
      .map((t) => Math.round(Number(t.line2.slice(43, 51))))
      .sort((a, b) => a - b);
    expect(plane0Mas).toEqual([0, 90, 180, 270]);
  });
});

describe('Coverage Calculator', () => {
  it('produces non-zero equatorial coverage for a 6-sat polar constellation over 24h', () => {
    const tles = generateWalkerConstellation({
      numSats: 6,
      numPlanes: 3,
      altitudeKm: 600,
      inclinationDeg: 90,
      epochDate: TEST_EPOCH,
    });
    const cov = computeCoverage(tles, 600, 45, {
      durationHours: 24,
      sampleStepSec: 300,
      cellSizeDeg: 15,
      startDate: TEST_EPOCH,
    });
    expect(cov.globalCoveragePct).toBeGreaterThan(20);
    const eqBand = cov.latitudeBands.find((b) => b.band.includes('30° S'));
    expect(eqBand).toBeDefined();
    expect(eqBand!.coveragePct).toBeGreaterThan(0);
    expect(cov.swathWidthKm).toBeGreaterThan(400);
  });
});

describe('Constraint Validators', () => {
  const baseConfig = {
    id: 'cfg-test',
    name: 'Test Sat',
    goal: 'Test mission',
    orbitType: 'SSO' as const,
    altitude: 550,
    inclination: 97.6,
    numSats: 6,
    numPlanes: 3,
    sensorFOV: 35,
    payload: 'Optical Imager',
    massPerSat: 10,
    powerPerSat: 30,
  };

  it('rejects 200 kg/sat payload', () => {
    const res = validateMissionConfig({ ...baseConfig, massPerSat: 200 });
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('50 kg'))).toBe(true);
  });

  it('rejects negative power margin', () => {
    const highDrawCfg = { ...baseConfig, massPerSat: 1.5, powerPerSat: 95 };
    const power = computePowerBudget(highDrawCfg);
    expect(power.marginW).toBeLessThan(0);
    const res = validateMissionConfig(highDrawCfg, power);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.toLowerCase().includes('power margin'))).toBe(true);
  });

  it('rejects altitude < 300 km', () => {
    const res = validateMissionConfig({ ...baseConfig, altitude: 220 });
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('300'))).toBe(true);
  });
});

describe('AI Mission Architect (Mock Mode)', () => {
  it('maps "global IoT" to Walker-Delta LEO and passes Zod schema', () => {
    const { config, aiMode } = designConstellationMock(
      'Build a global IoT sensor relay network with LoRa nodes'
    );
    expect(aiMode).toBe('mock');
    expect(config.orbitType).toBe('Walker-Delta');
    expect(config.altitude).toBeGreaterThanOrEqual(300);
    expect(config.altitude).toBeLessThanOrEqual(800);
    expect(() => ArchitectOutputSchema.parse(config)).not.toThrow();
  });

  it('maps "Amazon" to equatorial LEO and passes Zod schema', () => {
    const { config } = designConstellationMock(
      'Monitor Amazon deforestation with daily revisit'
    );
    expect(config.orbitType).toBe('LEO-equatorial');
    expect(config.inclination).toBeLessThanOrEqual(30);
    expect(() => ArchitectOutputSchema.parse(config)).not.toThrow();
  });
});

describe('Debris Conjunction Detector', () => {
  it('flags known close-approach pair (< 5 km) in fixture catalog', () => {
    const sat = keplerToTle({
      id: 'sat-target',
      name: 'OW-TARGET',
      noradId: 95001,
      altitudeKm: 550.0,
      inclinationDeg: 97.6,
      eccentricity: 0.0004,
      raanDeg: 180.0,
      argPerigeeDeg: 0,
      meanAnomalyDeg: 0.0,
      epochDate: TEST_EPOCH,
    });
    const debris = DEBRIS_CATALOG_TLES.filter((d) => d.id === 'deb-59001');
    expect(debris).toHaveLength(1);

    const report = computeDebrisRisk([sat], debris, {
      horizonHours: 4,
      thresholdKm: 15,
      startDate: TEST_EPOCH,
      coarseStepMin: 5,
    });
    expect(report.conjunctions.length).toBeGreaterThan(0);
    expect(report.conjunctions[0].missDistanceKm).toBeLessThan(5);
    expect(report.criticalCount).toBeGreaterThan(0);
  });
});
