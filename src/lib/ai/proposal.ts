import type {
  ConstraintReport,
  CoverageReport,
  MissionConfig,
} from '../orbital/types';

function formatUsd(val: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(val);
}

/**
 * Deterministic Markdown Mission Proposal composer (zero API keys required).
 */
export function generateProposalMarkdownMock(
  config: MissionConfig,
  coverage: CoverageReport,
  constraints: ConstraintReport
): string {
  const { power, link, mass, debris, cost, validation } = constraints;
  const topConjunctions = debris.conjunctions.slice(0, 5);
  const conjLines =
    topConjunctions.length > 0
      ? topConjunctions
          .map(
            (c) =>
              `| ${c.satName} | ${c.debrisName} | ${c.missDistanceKm.toFixed(2)} km | T+${Math.round(c.tcaMinutes / 60)}h ${c.tcaMinutes % 60}m | ${c.severity.toUpperCase()} |`
          )
          .join('\n')
      : '| None | No close approaches < 25 km in 72h | — | — | NOMINAL |';

  const bandLines = coverage.latitudeBands
    .map(
      (b) =>
        `| ${b.band} | ${b.coveragePct.toFixed(1)}% | ${b.avgRevisitHours.toFixed(2)} h |`
    )
    .join('\n');

  const dateStr = new Date().toISOString().slice(0, 10);

  return `# Mission Proposal: ${config.name}

**Prepared:** ${dateStr}  
**Architecture:** ${config.numSats}-Satellite ${config.orbitType} (${config.numSats}/${config.numPlanes}/${config.phaseFactor ?? 1})  
**Total Estimated Budget:** ${formatUsd(cost.totalCostUsd)} (${formatUsd(cost.costPerSatUsd)} per spacecraft)

## 1. Mission Overview

${config.goal}

${config.reasoning ?? ''}

${
  config.adjustments && config.adjustments.length > 0
    ? `### Design Guardrails Applied\n${config.adjustments.map((a) => `- ${a}`).join('\n')}`
    : ''
}

## 2. Constellation Design

| Parameter | Value |
| :--- | :--- |
| Orbit Regime | ${config.orbitType} |
| Altitude | ${config.altitude} km |
| Inclination | ${config.inclination.toFixed(1)}° |
| Total Spacecraft | ${config.numSats} satellites |
| Orbital Planes | ${config.numPlanes} planes |
| Orbital Period | ${constraints.orbitalPeriodMin.toFixed(1)} min |
| Orbital Velocity | ${constraints.orbitalVelocityKmS.toFixed(2)} km/s |
| Payload | ${config.payload} |
| Sensor FOV (Full Cone) | ${config.sensorFOV}° |
| Ground Swath Width | ${coverage.swathWidthKm} km |

## 3. Orbital Parameters & Ground Segment

Each spacecraft is propagated via SGP4/SDP4 with a near-circular eccentricity (e = ${config.eccentricity ?? 0.0004}) to maintain uniform ground-track altitude and consistent imaging/link geometry. The baseline ground segment leverages 12 globally distributed S/X-band stations (including Svalbard, Kiruna, Goldstone, Madrid, Canberra, Troll, and McMurdo) for polar and mid-latitude downlink passes.

## 4. Coverage Analysis (24-Hour Simulation)

- **Global Weighted Coverage:** ${coverage.globalCoveragePct.toFixed(1)}%
- **Average Revisit Time:** ${coverage.avgRevisitHours.toFixed(2)} hours
- **Maximum Coverage Gap:** ${coverage.maxGapHours.toFixed(2)} hours
- **Swath Half-Angle:** ${coverage.swathHalfAngleDeg.toFixed(2)}°

| Latitude Band | Coverage % | Avg Revisit |
| :--- | :---: | :---: |
${bandLines}

## 5. Engineering Constraint Budgets

### Power Budget
- **Solar Array Area:** ${power.solarPanelAreaM2} m² (30% triple-junction GaAs, 1361 W/m² flux)
- **Eclipse Fraction:** ${(power.eclipseFraction * 100).toFixed(1)}% per orbit
- **Orbit-Averaged Generation:** ${power.orbitAvgGenerationW.toFixed(1)} W vs. **Total Draw:** ${power.totalDrawW.toFixed(1)} W (Payload ${power.payloadDrawW.toFixed(1)} W + Bus ${power.busDrawW.toFixed(1)} W)
- **Power Margin:** ${power.marginW >= 0 ? '+' : ''}${power.marginW.toFixed(1)} W (${power.marginPct.toFixed(1)}%) — **${power.status.toUpperCase()}**

### RF Link Budget (S-Band 2.4 GHz, 10° Elevation)
- **Max Slant Range:** ${link.slantRangeKm} km
- **Free-Space Path Loss:** ${link.freeSpacePathLossDb.toFixed(1)} dB
- **TX Power / Gains:** ${link.txPowerDbm.toFixed(1)} dBm TX, ${link.txGainDbi} dBi sat, ${link.rxGainDbi} dBi ground
- **Link Margin:** ${link.linkMarginDb >= 0 ? '+' : ''}${link.linkMarginDb.toFixed(1)} dB (${link.dataRateMbps.toFixed(2)} Mbps est.) — **${link.status.toUpperCase()}**

### Mass Budget (${mass.limitKg} kg Class Envelope)
- **Payload:** ${mass.payloadKg} kg · **Structure:** ${mass.structureKg} kg · **Power:** ${mass.powerKg} kg · **Comms:** ${mass.commsKg} kg · **ADCS:** ${mass.adcsKg} kg
- **Total Spacecraft Mass:** ${mass.totalKg} kg (Margin: ${mass.marginKg >= 0 ? '+' : ''}${mass.marginKg} kg) — **${mass.status.toUpperCase()}**

## 6. Debris & Conjunction Risk Assessment (72-Hour Horizon)

- **Debris Catalog Screened:** ${debris.catalogCount} tracked LEO objects
- **Aggregate Risk Score:** ${debris.riskScore} / 100 (**${debris.status.toUpperCase()}**)
- **Critical Conjunctions (< 5 km):** ${debris.criticalCount} · **Moderate (< 12 km):** ${debris.moderateCount}

| Satellite | Debris Object | Miss Distance | Time to TCA | Severity |
| :--- | :--- | :---: | :---: | :---: |
${conjLines}

## 7. Cost Breakdown

| Cost Item | Estimate (USD) | Basis |
| :--- | ---: | :--- |
| Rideshare Launch | ${formatUsd(cost.launchCostUsd)} | ${(config.numSats * config.massPerSat).toFixed(1)} kg @ ${formatUsd(cost.launchRatePerKg)}/kg |
| Spacecraft Buses | ${formatUsd(cost.spacecraftBusCostUsd)} | ${config.numSats}× ${config.massPerSat} kg volume-discounted |
| Payload Integration | ${formatUsd(cost.payloadCostUsd)} | ${config.payload} |
| Ground Segment & Ops (2 yr) | ${formatUsd(cost.groundOpsCostUsd)} | Network leases & flight ops software |
| Insurance & Contingency (12%) | ${formatUsd(cost.insuranceAndContingencyUsd)} | Standard small-sat reserve |
| **Total Mission Cost** | **${formatUsd(cost.totalCostUsd)}** | **${formatUsd(cost.costPerSatUsd)} / satellite** |

## 8. Validation Summary & Next Steps

${
  validation.valid
    ? '- **Design Envelope:** All mandatory pico-satellite mass, power, and altitude checks PASSED.'
    : validation.errors.map((e) => `- **Blocker:** ${e}`).join('\n')
}
${validation.warnings.map((w) => `- **Advisory:** ${w}`).join('\n')}

1. **Phase A (Weeks 1–4):** Lock orbital altitude with rideshare launch aggregator manifest and verify live CelesTrak GP ephemerides.
2. **Phase B (Months 2–4):** Execute hardware-in-the-loop flat-sat testing for ADCS detumbling, EPS eclipse cycling, and S-band link verification.
3. **Phase C (Months 5–8):** Complete environmental qualification (TVAC, vibe), ITU/FCC frequency filing, and launch dispenser integration.
4. **Operations:** Deploy automated 72-hour CDM screening pipeline with differential drag phasing maneuvers for collision avoidance.
`;
}
