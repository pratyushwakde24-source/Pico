import issRaw from './tle/iss.json';
import hubbleRaw from './tle/hubble.json';
import groundStationsRaw from './tle/ground-stations.json';
import { DEBRIS_CATALOG_TLES, STARLINK_SHELL_TLES } from './tleCatalog';
import type { GroundStation, TleRecord } from '../lib/orbital/types';

export const ISS_TLE: TleRecord = {
  ...(issRaw as TleRecord),
  category: 'iss',
};

export const HUBBLE_TLE: TleRecord = {
  ...(hubbleRaw as TleRecord),
  category: 'hubble',
};

export const GROUND_STATIONS: GroundStation[] = groundStationsRaw as GroundStation[];

export { STARLINK_SHELL_TLES, DEBRIS_CATALOG_TLES };
