import { z } from 'zod';
import { computeCostEstimate } from '../orbital/constraints';
import { computeSsoInclinationDeg } from '../orbital/kepler';
import type { MissionConfig } from '../orbital/types';

export const ArchitectOutputSchema = z.object({
  name: z.string().min(3).max(80),
  orbitType: z.enum(['SSO', 'LEO-equatorial', 'LEO-polar', 'Walker-Delta']),
  altitude: z.number().min(300).max(2000),
  inclination: z.number().min(0).max(98),
  numSats: z.number().int().min(1).max(50),
  numPlanes: z.number().int().min(1).max(10),
  payload: z.string().min(3).max(120),
  sensorFOV: z.number().min(10).max(60),
  massPerSat: z.number().min(0.5).max(50),
  powerPerSat: z.number().min(1).max(100),
  estimatedCost: z.number().min(10000),
  reasoning: z.string().min(20),
});

export type ArchitectOutput = z.infer<typeof ArchitectOutputSchema>;

/**
 * Validates raw candidate parameters against pico-satellite engineering bounds
 * and auto-adjusts out-of-range values with clear explanations.
 */
export function sanitizeAndValidateDesign(
  raw: Partial<ArchitectOutput>,
  goal: string
): { design: ArchitectOutput; adjustments: string[] } {
  const adjustments: string[] = [];

  let altitude = Number(raw.altitude ?? 550);
  if (altitude < 300) {
    adjustments.push(`Raised altitude from ${altitude} km to 350 km to avoid rapid atmospheric reentry.`);
    altitude = 350;
  } else if (altitude > 2000) {
    adjustments.push(`Lowered altitude from ${altitude} km to 1200 km to stay within LEO radiation/link limits.`);
    altitude = 1200;
  }

  let massPerSat = Number(raw.massPerSat ?? 8);
  if (massPerSat > 50) {
    adjustments.push(`Reduced spacecraft mass from ${massPerSat} kg to 50 kg (maximum pico/micro-sat cap).`);
    massPerSat = 50;
  } else if (massPerSat < 0.5) {
    adjustments.push(`Increased spacecraft mass from ${massPerSat} kg to 0.5 kg (minimum 1P PocketQube).`);
    massPerSat = 0.5;
  }

  let powerPerSat = Number(raw.powerPerSat ?? 24);
  if (powerPerSat > 100) {
    adjustments.push(`Capped power draw from ${powerPerSat} W to 100 W (maximum spacecraft bus envelope).`);
    powerPerSat = 100;
  } else if (powerPerSat < 1) {
    powerPerSat = 1;
  }

  let numSats = Math.round(Number(raw.numSats ?? 6));
  if (numSats > 50) {
    adjustments.push(`Capped constellation size from ${numSats} to 50 satellites for demo tractability.`);
    numSats = 50;
  } else if (numSats < 1) {
    numSats = 1;
  }

  let numPlanes = Math.round(Number(raw.numPlanes ?? Math.min(3, numSats)));
  numPlanes = Math.max(1, Math.min(10, Math.min(numSats, numPlanes)));

  let sensorFOV = Number(raw.sensorFOV ?? 35);
  sensorFOV = Math.max(10, Math.min(60, Math.round(sensorFOV)));

  const orbitType = raw.orbitType ?? 'SSO';
  let inclination = Number(
    raw.inclination ??
      (orbitType === 'SSO'
        ? computeSsoInclinationDeg(altitude)
        : orbitType === 'LEO-polar'
          ? 90
          : orbitType === 'LEO-equatorial'
            ? 15
            : 53)
  );
  inclination = Math.max(0, Math.min(98, Number(inclination.toFixed(1))));

  const name = (raw.name && raw.name.trim().length >= 3) ? raw.name.trim().slice(0, 80) : 'Custom LEO Mission';
  const payload = (raw.payload && raw.payload.trim().length >= 3) ? raw.payload.trim().slice(0, 120) : 'Compact Multispectral Sensor';

  // Ensure positive power margin by gently adjusting powerPerSat if mass is too small
  const maxSafePower = (0.025 + massPerSat * 0.029) * 0.3 * 1361 * 0.78 * 0.62;
  if (powerPerSat > maxSafePower && maxSafePower >= 2) {
    const adjusted = Math.max(1, Math.floor(maxSafePower * 0.9));
    adjustments.push(
      `Scaled payload/bus power from ${powerPerSat} W to ${adjusted} W to keep orbit-averaged solar margin positive.`
    );
    powerPerSat = adjusted;
  }

  const tempConfig: MissionConfig = {
    id: 'temp',
    name,
    goal,
    orbitType,
    altitude: Math.round(altitude),
    inclination,
    numSats,
    numPlanes,
    sensorFOV,
    payload,
    massPerSat: Number(massPerSat.toFixed(1)),
    powerPerSat: Math.round(powerPerSat),
  };

  const estimatedCost = computeCostEstimate(tempConfig).totalCostUsd;

  const validated = ArchitectOutputSchema.parse({
    name,
    orbitType,
    altitude: Math.round(altitude),
    inclination,
    numSats,
    numPlanes,
    payload,
    sensorFOV,
    massPerSat: Number(massPerSat.toFixed(1)),
    powerPerSat: Math.round(powerPerSat),
    estimatedCost,
    reasoning:
      raw.reasoning && raw.reasoning.length >= 20
        ? raw.reasoning
        : `Selected a ${numSats}-satellite ${orbitType} architecture at ${Math.round(altitude)} km (${inclination}° inclination) tailored for: "${goal}".`,
  });

  return { design: validated, adjustments };
}

/**
 * Deterministic rule-based Mission Architect (runs with zero API keys).
 */
export function designConstellationMock(missionGoal: string): {
  config: MissionConfig;
  aiMode: 'mock';
} {
  const g = missionGoal.toLowerCase();
  let candidate: Partial<ArchitectOutput>;

  if (/amazon|rainforest|deforest|tropical|equator|brazil|congo|coral|reef|monsoon/.test(g)) {
    const wantsDaily = /daily|fast|frequent|hour/.test(g);
    candidate = {
      name: /amazon/.test(g) ? 'Amazon Canopy Watch' : 'Equatorial Earth Watch',
      orbitType: 'LEO-equatorial',
      altitude: 500,
      inclination: 18.0,
      numSats: wantsDaily ? 8 : 6,
      numPlanes: wantsDaily ? 2 : 2,
      sensorFOV: 36,
      payload: 'Multispectral Optical & NIR Imager (25m GSD)',
      massPerSat: 10,
      powerPerSat: 34,
      reasoning:
        'Targeted equatorial/tropical regions benefit from a low-inclination LEO orbit (18°), concentrating 100% of orbital passes over the target latitude band rather than wasting dwell time at the poles. At 500 km altitude, 25m optical resolution is achievable from a compact 10 kg CubeSat bus with generous solar and link margins.',
    };
  } else if (/wildfire|fire|thermal|smoke|infrared|crop|agri|ndvi|flood|disaster/.test(g)) {
    candidate = {
      name: /fire/.test(g) ? 'Wildfire Thermal Patrol' : 'Rapid Hazard Monitor',
      orbitType: 'SSO',
      altitude: 550,
      inclination: Number(computeSsoInclinationDeg(550).toFixed(1)),
      numSats: 12,
      numPlanes: 4,
      sensorFOV: 42,
      payload: 'LWIR Thermal Hotspot & SWIR Optical Camera',
      massPerSat: 12,
      powerPerSat: 40,
      reasoning:
        'Sun-Synchronous Orbit (550 km, 97.6°) provides repeatable local solar lighting across mid-latitudes so thermal anomaly baselines remain consistent day-over-day. Deploying 12 satellites in 4 Walker Star planes dramatically compresses revisit gaps to detect early fire ignition plumes.',
    };
  } else if (/polar|arctic|antarctic|ice|glacier|albedo|aurora|tundra|ozone/.test(g)) {
    candidate = {
      name: 'Polar Climate Monitor',
      orbitType: 'LEO-polar',
      altitude: 700,
      inclination: 90.0,
      numSats: 4,
      numPlanes: 2,
      sensorFOV: 46,
      payload: 'Broadband Infrared & Ice Albedo Radiometer',
      massPerSat: 8,
      powerPerSat: 24,
      reasoning:
        'A true 90° polar orbit passes directly over both Arctic and Antarctic latitudes on every revolution, maximizing ground station contact opportunities with Svalbard, Kiruna, Troll, and McMurdo. Raising altitude to 700 km enlarges swath coverage per pass and reduces atmospheric drag.',
    };
  } else if (/iot|lora|mesh|sensor|relay|comms|internet|maritime|ship|ais|ads-b|aviation|global/.test(g)) {
    const isLarge = /global|world|continuous|real.?time|low.?latency/.test(g);
    candidate = {
      name: /iot|lora/.test(g) ? 'Global IoT Relay' : 'Global Mesh Constellation',
      orbitType: 'Walker-Delta',
      altitude: 420,
      inclination: 53.0,
      numSats: isLarge ? 24 : 16,
      numPlanes: isLarge ? 6 : 4,
      sensorFOV: 58,
      payload: 'UHF/LoRa Store-and-Forward & AIS Transceiver',
      massPerSat: 2.5,
      powerPerSat: 8,
      reasoning:
        'A Walker Delta constellation at 420 km and 53° inclination balances global population and maritime lane coverage with minimal RF free-space path loss for low-power ground terminals. Lightweight 2.5 kg PocketQube/2U buses dramatically lower rideshare launch costs across 24 nodes.',
    };
  } else if (/sar|radar|cloud|ocean|oil|spill|night|all.?weather/.test(g)) {
    candidate = {
      name: 'All-Weather Ocean SAR',
      orbitType: 'SSO',
      altitude: 580,
      inclination: Number(computeSsoInclinationDeg(580).toFixed(1)),
      numSats: 6,
      numPlanes: 3,
      sensorFOV: 28,
      payload: 'X-Band Compact Synthetic Aperture Radar',
      massPerSat: 28,
      powerPerSat: 72,
      reasoning:
        'Synthetic Aperture Radar penetrates cloud cover and operates in darkness for maritime surveillance and oil-spill detection. A dawn-dusk 580 km SSO maximizes continuous solar illumination on the arrays to support the 72 W peak radar duty cycle within a 28 kg micro-sat bus.',
    };
  } else {
    // Check if user requested something intentionally over constraint (e.g. "200kg" or "150km")
    const massMatch = g.match(/(\d+(?:\.\d+)?)\s*kg/);
    const altMatch = g.match(/(\d+)\s*km/);
    const requestedMass = massMatch ? Number(massMatch[1]) : 8;
    const requestedAlt = altMatch ? Number(altMatch[1]) : 550;

    candidate = {
      name: 'OrbitWeaver Custom Mission',
      orbitType: 'SSO',
      altitude: requestedAlt,
      inclination: Number(computeSsoInclinationDeg(Math.min(2000, Math.max(300, requestedAlt))).toFixed(1)),
      numSats: 6,
      numPlanes: 3,
      sensorFOV: 38,
      payload: 'Modular Multispectral Optical Payload',
      massPerSat: requestedMass,
      powerPerSat: 26,
      reasoning:
        'Without a specialized keyword trigger, OrbitWeaver selected a versatile 6-satellite SSO constellation (3 planes) offering balanced mid-latitude and global Earth observation coverage, predictable lighting geometry, and low rideshare launch cost.',
    };
  }

  const { design, adjustments } = sanitizeAndValidateDesign(candidate, missionGoal);

  return {
    config: {
      id: `mission-${Date.now()}`,
      goal: missionGoal,
      ...design,
      eccentricity: 0.0004,
      phaseFactor: 1,
      adjustments,
      createdAt: new Date().toISOString(),
      aiMode: 'mock',
    },
    aiMode: 'mock',
  };
}
