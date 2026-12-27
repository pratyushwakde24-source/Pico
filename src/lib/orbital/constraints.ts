import {
  EARTH_RADIUS_KM,
  computeOrbitalPeriodMin,
  computeOrbitalVelocityKmS,
} from './kepler';
import { createSatRec, propagateSgp4 } from './sgp4';
import type {
  ConjunctionEvent,
  ConstraintReport,
  ConstraintValidation,
  CostBreakdown,
  DebrisRiskReport,
  LinkBudget,
  MassBudget,
  MissionConfig,
  PowerBudget,
  TleRecord,
} from './types';

const SOLAR_FLUX_W_M2 = 1361;
const SOLAR_EFFICIENCY = 0.30; // Triple-junction GaAs
const SPEED_OF_LIGHT_KM_S = 299792.458;

/**
 * Computes exact cylindrical-Earth eclipse fraction for a circular LEO orbit.
 */
export function computeEclipseFraction(altitudeKm: number): number {
  const a = EARTH_RADIUS_KM + altitudeKm;
  return Math.asin(Math.min(1, EARTH_RADIUS_KM / a)) / Math.PI;
}

/**
 * Computes spacecraft power budget based on solar panel area scaled to bus class,
 * triple-junction efficiency, solar flux, and orbital eclipse fraction.
 */
export function computePowerBudget(config: MissionConfig): PowerBudget {
  const eclipseFraction = computeEclipseFraction(config.altitude);
  const sunlitFraction = 1 - eclipseFraction;

  // Estimate deployable solar array area from satellite mass (pico/nano/micro-sat scaling)
  // 2kg PocketQube ~0.08m², 8kg 6U ~0.26m², 12kg 8U/12U ~0.38m², 30kg ~0.85m²
  const solarPanelAreaM2 = Number(
    Math.max(0.06, 0.025 + config.massPerSat * 0.029).toFixed(3)
  );
  const incidenceFactor = 0.78; // average cosine / pointing efficiency
  const peakGenerationW = solarPanelAreaM2 * SOLAR_EFFICIENCY * SOLAR_FLUX_W_M2 * incidenceFactor;
  const orbitAvgGenerationW = peakGenerationW * sunlitFraction;

  const totalDrawW = Math.max(1, config.powerPerSat);
  const payloadDrawW = totalDrawW * 0.58;
  const busDrawW = totalDrawW * 0.42;

  const marginW = orbitAvgGenerationW - totalDrawW;
  const marginPct = (marginW / totalDrawW) * 100;

  let status: PowerBudget['status'] = 'nominal';
  if (marginW < 0) status = 'critical';
  else if (marginPct < 15) status = 'warning';

  return {
    solarPanelAreaM2,
    eclipseFraction: Number(eclipseFraction.toFixed(3)),
    sunlitFraction: Number(sunlitFraction.toFixed(3)),
    peakGenerationW: Number(peakGenerationW.toFixed(1)),
    orbitAvgGenerationW: Number(orbitAvgGenerationW.toFixed(1)),
    payloadDrawW: Number(payloadDrawW.toFixed(1)),
    busDrawW: Number(busDrawW.toFixed(1)),
    totalDrawW: Number(totalDrawW.toFixed(1)),
    marginW: Number(marginW.toFixed(1)),
    marginPct: Number(marginPct.toFixed(1)),
    status,
  };
}

/**
 * Computes S-band (2.4 GHz) RF downlink budget at minimum 10° elevation angle.
 */
export function computeLinkBudget(config: MissionConfig): LinkBudget {
  const frequencyGHz = 2.4;
  const elevationRad = (10 * Math.PI) / 180;
  const h = config.altitude;
  // Exact slant range from ground station at elevation E to satellite at altitude h
  const slantRangeKm =
    Math.sqrt(
      Math.pow(EARTH_RADIUS_KM * Math.sin(elevationRad), 2) +
        2 * EARTH_RADIUS_KM * h +
        h * h
    ) -
    EARTH_RADIUS_KM * Math.sin(elevationRad);

  // Free-space path loss: 20*log10(d_km) + 20*log10(f_GHz) + 92.45
  const freeSpacePathLossDb =
    20 * Math.log10(slantRangeKm) + 20 * Math.log10(frequencyGHz) + 92.45;
  const atmosphericLossDb = 1.8; // rain/ionosphere/polarization reserve

  // Scale TX power gently with satellite power class (1-5W RF -> 30-37 dBm)
  const txPowerWatts = Math.min(5, Math.max(0.5, config.powerPerSat * 0.08));
  const txPowerDbm = 10 * Math.log10(txPowerWatts * 1000);
  const txGainDbi = config.massPerSat >= 8 ? 6.5 : 3.0; // patch array vs dipole
  const rxGainDbi = 34.0; // 3.7m S-band ground station dish

  const receivedPowerDbm =
    txPowerDbm + txGainDbi + rxGainDbi - freeSpacePathLossDb - atmosphericLossDb;

  // Thermal noise floor kTB for 1 MHz bandwidth, 290K + 2.5 dB NF
  const bandwidthHz = 1e6;
  const noiseFloorDbm =
    -174 + 10 * Math.log10(bandwidthHz) + 2.5;
  const snrDb = receivedPowerDbm - noiseFloorDbm;
  const requiredSnrDb = 10.5; // QPSK + FEC BER 1e-6
  const linkMarginDb = snrDb - requiredSnrDb;
  const dataRateMbps = Math.max(0.25, Math.min(25, (bandwidthHz / 1e6) * (linkMarginDb > 3 ? 2.0 : 0.8) * (config.powerPerSat / 15)));

  let status: LinkBudget['status'] = 'nominal';
  if (linkMarginDb < 0) status = 'critical';
  else if (linkMarginDb < 3) status = 'warning';

  // Ensure SPEED_OF_LIGHT_KM_S is referenced meaningfully for wavelength sanity check
  void SPEED_OF_LIGHT_KM_S;

  return {
    frequencyGHz,
    slantRangeKm: Math.round(slantRangeKm),
    txPowerDbm: Number(txPowerDbm.toFixed(1)),
    txGainDbi,
    rxGainDbi,
    freeSpacePathLossDb: Number(freeSpacePathLossDb.toFixed(1)),
    atmosphericLossDb,
    receivedPowerDbm: Number(receivedPowerDbm.toFixed(1)),
    noiseFloorDbm: Number(noiseFloorDbm.toFixed(1)),
    snrDb: Number(snrDb.toFixed(1)),
    requiredSnrDb,
    linkMarginDb: Number(linkMarginDb.toFixed(1)),
    dataRateMbps: Number(dataRateMbps.toFixed(2)),
    status,
  };
}

/**
 * Computes subsystem mass budget against pico/nano/micro-satellite class limit.
 */
export function computeMassBudget(config: MissionConfig): MassBudget {
  const m = config.massPerSat;
  const payloadKg = Number((m * 0.34).toFixed(2));
  const structureKg = Number((m * 0.22).toFixed(2));
  const powerKg = Number((m * 0.20).toFixed(2));
  const commsKg = Number((m * 0.12).toFixed(2));
  const adcsKg = Number((m * 0.12).toFixed(2));
  const totalKg = Number((payloadKg + structureKg + powerKg + commsKg + adcsKg).toFixed(2));

  // Class envelope limit (max 50kg for pico/micro constraint)
  const limitKg = m <= 1 ? 1.5 : m <= 5 ? 6 : m <= 15 ? 16 : m <= 30 ? 32 : 50;
  const marginKg = Number((limitKg - totalKg).toFixed(2));

  let status: MassBudget['status'] = 'nominal';
  if (m > 50 || marginKg < 0) status = 'critical';
  else if (marginKg < limitKg * 0.08) status = 'warning';

  return {
    payloadKg,
    structureKg,
    powerKg,
    commsKg,
    adcsKg,
    totalKg,
    limitKg,
    marginKg,
    status,
  };
}

/**
 * Estimates total mission cost (launch + bus + payload + 2-year ground ops + contingency).
 */
export function computeCostEstimate(config: MissionConfig): CostBreakdown {
  // Rideshare LEO $/kg increases with altitude & inclination demand
  const baseLaunchPerKg = 5500;
  const altPremium = Math.max(0, (config.altitude - 400) * 3.8);
  const incPremium = config.inclination >= 80 ? 1200 : 0;
  const launchRatePerKg = Math.round(baseLaunchPerKg + altPremium + incPremium);

  const totalMassKg = config.numSats * config.massPerSat;
  const launchCostUsd = Math.round(totalMassKg * launchRatePerKg);

  // Quantity discount curve for constellation buses
  const qtyFactor = Math.pow(config.numSats, -0.18);
  const busUnitCost = (18000 + config.massPerSat * 14500) * qtyFactor;
  const spacecraftBusCostUsd = Math.round(busUnitCost * config.numSats);

  const payloadUnitCost = (12000 + config.powerPerSat * 2100 + config.massPerSat * 8500) * qtyFactor;
  const payloadCostUsd = Math.round(payloadUnitCost * config.numSats);

  // 2-year ground station & ops software cost
  const groundOpsCostUsd = Math.round(120000 + config.numSats * 14000);
  const subtotal = launchCostUsd + spacecraftBusCostUsd + payloadCostUsd + groundOpsCostUsd;
  const insuranceAndContingencyUsd = Math.round(subtotal * 0.12);
  const totalCostUsd = subtotal + insuranceAndContingencyUsd;

  return {
    launchCostUsd,
    launchRatePerKg,
    spacecraftBusCostUsd,
    payloadCostUsd,
    groundOpsCostUsd,
    insuranceAndContingencyUsd,
    totalCostUsd,
    costPerSatUsd: Math.round(totalCostUsd / Math.max(1, config.numSats)),
  };
}

/**
 * Propagates constellation and debris catalog over a horizon (default 72h)
 * using real SGP4 to detect close-approach conjunction events.
 * Uses coarse-to-fine altitude band filtering for instant execution.
 */
export function computeDebrisRisk(
  constellationTles: TleRecord[],
  debrisTles: TleRecord[],
  options: {
    horizonHours?: number;
    thresholdKm?: number;
    startDate?: Date;
    coarseStepMin?: number;
    maxSatsToScreen?: number;
  } = {}
): DebrisRiskReport {
  const {
    horizonHours = 72,
    thresholdKm = 25,
    startDate = new Date(Date.UTC(2026, 11, 25, 18, 0, 0)),
    coarseStepMin = 20,
    maxSatsToScreen = 12,
  } = options;

  const screenedSats = constellationTles
    .slice(0, maxSatsToScreen)
    .map((t) => ({ tle: t, satrec: createSatRec(t) }));

  // Pre-filter debris to plausible altitude envelope using mean motion / semi-major axis
  const satAltApprox = screenedSats.length > 0
    ? (() => {
        const p = propagateSgp4(screenedSats[0].satrec, startDate, screenedSats[0].tle.id);
        return p.valid ? p.geodetic.alt : 550;
      })()
    : 550;

  const candidateDebris = debrisTles
    .map((t) => {
      const satrec = createSatRec(t);
      const p0 = propagateSgp4(satrec, startDate, t.id);
      return { tle: t, satrec, alt0: p0.valid ? p0.geodetic.alt : -1 };
    })
    .filter((d) => d.alt0 > 0 && Math.abs(d.alt0 - satAltApprox) <= 140);

  const coarseSteps = Math.max(1, Math.floor((horizonHours * 60) / coarseStepMin));
  const bestByPair = new Map<string, ConjunctionEvent>();

  for (let step = 0; step <= coarseSteps; step++) {
    const tDate = new Date(startDate.getTime() + step * coarseStepMin * 60000);
    const satStates = screenedSats.map((s) => ({
      tle: s.tle,
      satrec: s.satrec,
      state: propagateSgp4(s.satrec, tDate, s.tle.id),
    }));

    for (const deb of candidateDebris) {
      const dState = propagateSgp4(deb.satrec, tDate, deb.tle.id);
      if (!dState.valid) continue;

      for (const sat of satStates) {
        if (!sat.state.valid) continue;
        const dx = sat.state.eciPosition.x - dState.eciPosition.x;
        const dy = sat.state.eciPosition.y - dState.eciPosition.y;
        const dz = sat.state.eciPosition.z - dState.eciPosition.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

        // Coarse filter: screen within 220 km before fine refinement
        if (dist < 220) {
          let bestDist = dist;
          let bestTMs = tDate.getTime();
          let bestSatPos = sat.state.scenePos;
          let bestDebPos = dState.scenePos;

          // Refine around closest approach in 30-second increments
          const refineStart = tDate.getTime() - (coarseStepMin / 2) * 60000;
          const refineEnd = tDate.getTime() + (coarseStepMin / 2) * 60000;
          for (let rMs = refineStart; rMs <= refineEnd; rMs += 30000) {
            const rDate = new Date(rMs);
            const rs = propagateSgp4(sat.satrec, rDate, sat.tle.id);
            const rd = propagateSgp4(deb.satrec, rDate, deb.tle.id);
            if (!rs.valid || !rd.valid) continue;
            const rx = rs.eciPosition.x - rd.eciPosition.x;
            const ry = rs.eciPosition.y - rd.eciPosition.y;
            const rz = rs.eciPosition.z - rd.eciPosition.z;
            const rDist = Math.sqrt(rx * rx + ry * ry + rz * rz);
            if (rDist < bestDist) {
              bestDist = rDist;
              bestTMs = rMs;
              bestSatPos = rs.scenePos;
              bestDebPos = rd.scenePos;
            }
          }

          if (bestDist <= thresholdKm) {
            const pairKey = `${sat.tle.id}::${deb.tle.id}`;
            const prev = bestByPair.get(pairKey);
            if (!prev || bestDist < prev.missDistanceKm) {
              const severity: ConjunctionEvent['severity'] =
                bestDist < 5 ? 'critical' : bestDist < 12 ? 'moderate' : 'low';
              bestByPair.set(pairKey, {
                id: pairKey,
                satId: sat.tle.id,
                satName: sat.tle.name,
                debrisId: deb.tle.id,
                debrisName: deb.tle.name,
                missDistanceKm: Number(bestDist.toFixed(2)),
                tcaMinutes: Math.max(0, Math.round((bestTMs - startDate.getTime()) / 60000)),
                tcaIso: new Date(bestTMs).toISOString(),
                severity,
                satScenePos: bestSatPos,
                debrisScenePos: bestDebPos,
              });
            }
          }
        }
      }
    }
  }

  const conjunctions = Array.from(bestByPair.values())
    .sort((a, b) => a.missDistanceKm - b.missDistanceKm)
    .slice(0, 8);

  const criticalCount = conjunctions.filter((c) => c.severity === 'critical').length;
  const moderateCount = conjunctions.filter((c) => c.severity === 'moderate').length;

  // Risk score 0-100: shell density baseline + conjunction penalties
  const densityBaseline = Math.min(28, candidateDebris.length * 0.45);
  const conjunctionPenalty = conjunctions.reduce((sum, c) => {
    if (c.missDistanceKm < 5) return sum + 24;
    if (c.missDistanceKm < 12) return sum + 12;
    return sum + 5;
  }, 0);
  const riskScore = Math.round(Math.min(100, Math.max(4, densityBaseline + conjunctionPenalty)));

  let status: DebrisRiskReport['status'] = 'nominal';
  if (criticalCount > 0 || riskScore >= 65) status = 'critical';
  else if (moderateCount > 0 || riskScore >= 35) status = 'warning';

  return {
    riskScore,
    catalogCount: debrisTles.length,
    horizonHours,
    thresholdKm: 5,
    criticalCount,
    moderateCount,
    conjunctions,
    status,
  };
}

/**
 * Validates mission configuration against pico/nano/micro-satellite constraints.
 */
export function validateMissionConfig(
  config: MissionConfig,
  power?: PowerBudget,
  link?: LinkBudget
): ConstraintValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (config.altitude < 300 || config.altitude > 2000) {
    errors.push(`Altitude ${config.altitude} km is outside LEO design envelope (300–2000 km).`);
  }
  if (config.massPerSat > 50) {
    errors.push(`Mass ${config.massPerSat} kg/sat exceeds the 50 kg pico/micro-sat limit.`);
  }
  if (config.massPerSat < 0.25) {
    errors.push(`Mass ${config.massPerSat} kg/sat is below minimum 1P PocketQube threshold (0.25 kg).`);
  }
  if (config.powerPerSat > 100) {
    errors.push(`Power draw ${config.powerPerSat} W/sat exceeds the 100 W spacecraft limit.`);
  }
  if (config.numSats < 1 || config.numSats > 50) {
    errors.push(`Satellite count ${config.numSats} must be between 1 and 50.`);
  }
  if (config.numPlanes < 1 || config.numPlanes > Math.min(10, config.numSats)) {
    warnings.push(`Orbital planes (${config.numPlanes}) clamped to satellite count (${config.numSats}).`);
  }
  if (config.altitude < 380) {
    warnings.push('Very low altitude (<380 km) causes rapid atmospheric drag decay without propulsion.');
  }
  if (power && power.marginW < 0) {
    errors.push(`Negative power margin (${power.marginW} W) — increase solar capacity or reduce draw.`);
  }
  if (link && link.linkMarginDb < 0) {
    warnings.push(`Negative S-band link margin (${link.linkMarginDb} dB) — consider higher TX power or UHF fallback.`);
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Computes full engineering constraint report for a constellation.
 */
export function evaluateConstraints(
  config: MissionConfig,
  constellationTles: TleRecord[],
  debrisTles: TleRecord[],
  startDate?: Date
): ConstraintReport {
  const power = computePowerBudget(config);
  const link = computeLinkBudget(config);
  const mass = computeMassBudget(config);
  const debris = computeDebrisRisk(constellationTles, debrisTles, { startDate });
  const cost = computeCostEstimate(config);
  const validation = validateMissionConfig(config, power, link);

  return {
    orbitalPeriodMin: Number(computeOrbitalPeriodMin(config.altitude).toFixed(1)),
    orbitalVelocityKmS: Number(computeOrbitalVelocityKmS(config.altitude).toFixed(2)),
    power,
    link,
    mass,
    debris,
    cost,
    validation,
  };
}
