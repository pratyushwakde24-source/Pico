import { computeLookAngles, createSatRec, propagateSgp4 } from './sgp4';
import type { GroundPass, GroundStation, TleRecord } from './types';

/**
 * Computes real-time elevation and next pass window over a ground station network
 * using SGP4 propagation over the next 4 hours (stepped every 2 minutes).
 */
export function computeNextGroundPass(
  satTle: TleRecord,
  stations: GroundStation[],
  fromDate: Date,
  minElevationDeg = 10,
  searchHours = 4
): GroundPass | null {
  const satrec = createSatRec(satTle);
  const nowState = propagateSgp4(satrec, fromDate, satTle.id);
  if (!nowState.valid) return null;

  // Check if currently in view of any station
  let bestInView: GroundPass | null = null;
  for (const st of stations) {
    const look = computeLookAngles(st.lat, st.lon, st.altM / 1000, nowState.ecfPosition);
    if (look.elevationDeg >= minElevationDeg) {
      // Find approximate LOS
      let losTime = new Date(fromDate.getTime() + 60000);
      let maxEl = look.elevationDeg;
      for (let m = 1; m <= 20; m++) {
        const t = new Date(fromDate.getTime() + m * 60000);
        const p = propagateSgp4(satrec, t, satTle.id);
        if (!p.valid) break;
        const l = computeLookAngles(st.lat, st.lon, st.altM / 1000, p.ecfPosition);
        if (l.elevationDeg > maxEl) maxEl = l.elevationDeg;
        if (l.elevationDeg < minElevationDeg) {
          losTime = t;
          break;
        }
        losTime = t;
      }
      if (!bestInView || look.elevationDeg > bestInView.currentElevationDeg) {
        bestInView = {
          stationId: st.id,
          stationName: st.name,
          satId: satTle.id,
          satName: satTle.name,
          aosTime: fromDate,
          losTime,
          durationSec: Math.round((losTime.getTime() - fromDate.getTime()) / 1000),
          maxElevationDeg: Number(maxEl.toFixed(1)),
          secondsUntilAos: 0,
          inView: true,
          currentElevationDeg: Number(look.elevationDeg.toFixed(1)),
        };
      }
    }
  }
  if (bestInView) return bestInView;

  // Search forward for next AOS
  const stepSec = 60;
  const maxSteps = searchHours * 60;
  for (let step = 1; step <= maxSteps; step++) {
    const t = new Date(fromDate.getTime() + step * stepSec * 1000);
    const p = propagateSgp4(satrec, t, satTle.id);
    if (!p.valid) continue;

    for (const st of stations) {
      const look = computeLookAngles(st.lat, st.lon, st.altM / 1000, p.ecfPosition);
      if (look.elevationDeg >= minElevationDeg) {
        let maxEl = look.elevationDeg;
        let losTime = new Date(t.getTime() + 60000);
        for (let m = 1; m <= 20; m++) {
          const lt = new Date(t.getTime() + m * 60000);
          const lp = propagateSgp4(satrec, lt, satTle.id);
          if (!lp.valid) break;
          const ll = computeLookAngles(st.lat, st.lon, st.altM / 1000, lp.ecfPosition);
          if (ll.elevationDeg > maxEl) maxEl = ll.elevationDeg;
          if (ll.elevationDeg < minElevationDeg) {
            losTime = lt;
            break;
          }
          losTime = lt;
        }
        return {
          stationId: st.id,
          stationName: st.name,
          satId: satTle.id,
          satName: satTle.name,
          aosTime: t,
          losTime,
          durationSec: Math.round((losTime.getTime() - t.getTime()) / 1000),
          maxElevationDeg: Number(maxEl.toFixed(1)),
          secondsUntilAos: Math.round((t.getTime() - fromDate.getTime()) / 1000),
          inView: false,
          currentElevationDeg: Number(
            computeLookAngles(st.lat, st.lon, st.altM / 1000, nowState.ecfPosition).elevationDeg.toFixed(1)
          ),
        };
      }
    }
  }

  return null;
}

/**
 * Computes which ground stations currently have active line-of-sight contact (>10° el)
 * to any satellite in the provided list.
 */
export function computeActiveContacts(
  satStates: Array<{ id: string; ecfPosition: { x: number; y: number; z: number }; valid: boolean }>,
  stations: GroundStation[],
  minElevationDeg = 10
): Array<{ stationId: string; satId: string; elevationDeg: number }> {
  const contacts: Array<{ stationId: string; satId: string; elevationDeg: number }> = [];
  for (const st of stations) {
    const altKm = st.altM / 1000;
    for (const sat of satStates) {
      if (!sat.valid) continue;
      const look = computeLookAngles(st.lat, st.lon, altKm, sat.ecfPosition);
      if (look.elevationDeg >= minElevationDeg) {
        contacts.push({
          stationId: st.id,
          satId: sat.id,
          elevationDeg: Number(look.elevationDeg.toFixed(1)),
        });
      }
    }
  }
  return contacts;
}
