export type OrbitType = 'SSO' | 'LEO-equatorial' | 'LEO-polar' | 'Walker-Delta';

export interface TleRecord {
  id: string;
  name: string;
  noradId: number;
  line1: string;
  line2: string;
  category: 'constellation' | 'iss' | 'hubble' | 'starlink' | 'debris';
  planeIndex?: number;
  satIndexInPlane?: number;
  orbitColor?: string;
}

export interface MissionConfig {
  id: string;
  name: string;
  goal: string;
  orbitType: OrbitType;
  altitude: number; // km (300 - 2000)
  inclination: number; // deg (0 - 98)
  numSats: number; // 1 - 50
  numPlanes: number; // 1 - 10
  sensorFOV: number; // full cone deg (10 - 60)
  payload: string;
  massPerSat: number; // kg (0.5 - 50)
  powerPerSat: number; // W (1 - 100)
  eccentricity?: number;
  phaseFactor?: number;
  estimatedCost?: number;
  reasoning?: string;
  adjustments?: string[];
  createdAt?: string;
  aiMode?: 'live' | 'mock';
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface GeodeticPoint {
  lat: number; // degrees (-90 to +90)
  lon: number; // degrees (-180 to +180)
  alt: number; // km
}

export interface PropagationState {
  id: string;
  eciPosition: Vec3; // km
  eciVelocity: Vec3; // km/s
  ecfPosition: Vec3; // km
  geodetic: GeodeticPoint;
  speedKmS: number;
  scenePos: Vec3; // normalized units (Earth radius = 1)
  valid: boolean;
}

export interface GroundStation {
  id: string;
  name: string;
  region: string;
  lat: number;
  lon: number;
  altM: number;
  antennaType: string;
}

export interface GroundPass {
  stationId: string;
  stationName: string;
  satId: string;
  satName: string;
  aosTime: Date;
  losTime: Date;
  durationSec: number;
  maxElevationDeg: number;
  secondsUntilAos: number;
  inView: boolean;
  currentElevationDeg: number;
}

export interface CoverageCell {
  lat: number; // center latitude
  lon: number; // center longitude
  revisitHours: number; // average revisit gap in hours (Infinity capped at 24)
  coveragePct: number; // % of time covered
  passCount: number;
  lastPassMinutesAgo: number;
}

export interface LatitudeBandCoverage {
  band: string;
  latCenter: number;
  coveragePct: number;
  avgRevisitHours: number;
}

export interface CoverageTimePoint {
  hour: number;
  label: string;
  cumulativePct: number;
  instantPct: number;
}

export interface CoverageReport {
  globalCoveragePct: number;
  avgRevisitHours: number;
  maxGapHours: number;
  swathWidthKm: number;
  swathHalfAngleDeg: number;
  simDurationHours: number;
  sampleStepSec: number;
  cells: CoverageCell[];
  gridRows: number;
  gridCols: number;
  cellSizeDeg: number;
  latitudeBands: LatitudeBandCoverage[];
  timeline: CoverageTimePoint[];
}

export interface PowerBudget {
  solarPanelAreaM2: number;
  eclipseFraction: number;
  sunlitFraction: number;
  peakGenerationW: number;
  orbitAvgGenerationW: number;
  payloadDrawW: number;
  busDrawW: number;
  totalDrawW: number;
  marginW: number;
  marginPct: number;
  status: 'nominal' | 'warning' | 'critical';
}

export interface LinkBudget {
  frequencyGHz: number;
  slantRangeKm: number;
  txPowerDbm: number;
  txGainDbi: number;
  rxGainDbi: number;
  freeSpacePathLossDb: number;
  atmosphericLossDb: number;
  receivedPowerDbm: number;
  noiseFloorDbm: number;
  snrDb: number;
  requiredSnrDb: number;
  linkMarginDb: number;
  dataRateMbps: number;
  status: 'nominal' | 'warning' | 'critical';
}

export interface MassBudget {
  payloadKg: number;
  structureKg: number;
  powerKg: number;
  commsKg: number;
  adcsKg: number;
  totalKg: number;
  limitKg: number;
  marginKg: number;
  status: 'nominal' | 'warning' | 'critical';
}

export interface ConjunctionEvent {
  id: string;
  satId: string;
  satName: string;
  debrisId: string;
  debrisName: string;
  missDistanceKm: number;
  tcaMinutes: number; // minutes from epoch
  tcaIso: string;
  severity: 'low' | 'moderate' | 'critical';
  satScenePos?: Vec3;
  debrisScenePos?: Vec3;
}

export interface DebrisRiskReport {
  riskScore: number; // 0-100
  catalogCount: number;
  horizonHours: number;
  thresholdKm: number;
  criticalCount: number;
  moderateCount: number;
  conjunctions: ConjunctionEvent[];
  status: 'nominal' | 'warning' | 'critical';
}

export interface CostBreakdown {
  launchCostUsd: number;
  launchRatePerKg: number;
  spacecraftBusCostUsd: number;
  payloadCostUsd: number;
  groundOpsCostUsd: number;
  insuranceAndContingencyUsd: number;
  totalCostUsd: number;
  costPerSatUsd: number;
}

export interface ConstraintValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface ConstraintReport {
  orbitalPeriodMin: number;
  orbitalVelocityKmS: number;
  power: PowerBudget;
  link: LinkBudget;
  mass: MassBudget;
  debris: DebrisRiskReport;
  cost: CostBreakdown;
  validation: ConstraintValidation;
}

export interface PresetMission {
  id: string;
  name: string;
  summary: string;
  tags: string[];
  config: MissionConfig;
}

export interface SavedMission extends MissionConfig {
  savedAt: string;
  coveragePct?: number;
  avgRevisitHours?: number;
  riskScore?: number;
}
