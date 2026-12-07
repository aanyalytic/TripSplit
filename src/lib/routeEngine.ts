import {
  RouteLegSummary,
  TimelineIssue,
  TimelineValidationResult,
  TravelMode,
  TripStop,
} from '../types/trip';

export const TRAVEL_MODE_LABELS: Record<TravelMode, string> = {
  car: 'Car',
  cab: 'Cab / Taxi',
  bus: 'Bus',
  train: 'Train',
  flight: 'Flight',
  bike: 'Bike / Two-Wheeler',
  walking: 'Walking',
};

export function normalizeStopOrders(stops: TripStop[]): TripStop[] {
  return stops.map((stop, index) => ({
    ...stop,
    order: index,
    stayDurationMinutes: computeStayDurationMinutes(stop.arrivalTime, stop.departureTime),
  }));
}

export function computeStayDurationMinutes(arrivalTime: string, departureTime: string): number {
  const arr = Date.parse(arrivalTime);
  const dep = Date.parse(departureTime);
  if (Number.isNaN(arr) || Number.isNaN(dep)) return 0;
  return Math.max(0, Math.round((dep - arr) / 60000));
}

export function calculateTravelDurationMinutes(
  prevDepartureTime: string,
  nextArrivalTime: string
): number {
  const dep = Date.parse(prevDepartureTime);
  const arr = Date.parse(nextArrivalTime);
  if (Number.isNaN(dep) || Number.isNaN(arr)) return 0;
  return Math.round((arr - dep) / 60000);
}

export function formatDurationMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0m';
  const abs = Math.round(minutes);
  const days = Math.floor(abs / 1440);
  const hours = Math.floor((abs % 1440) / 60);
  const mins = abs % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0 || parts.length === 0) parts.push(`${mins}m`);
  return parts.join(' ');
}

export function addStopToRoute(stops: TripStop[], newStop: TripStop): TripStop[] {
  const sorted = [...stops].sort((a, b) => a.order - b.order);
  return normalizeStopOrders([...sorted, newStop]);
}

export function insertStopBetween(
  stops: TripStop[],
  afterIndex: number,
  newStop: TripStop
): TripStop[] {
  const sorted = [...stops].sort((a, b) => a.order - b.order);
  const clampedIdx = Math.max(0, Math.min(afterIndex + 1, sorted.length));
  const next = [...sorted.slice(0, clampedIdx), newStop, ...sorted.slice(clampedIdx)];
  return normalizeStopOrders(next);
}

export function reorderStops(
  stops: TripStop[],
  fromIndex: number,
  toIndex: number
): TripStop[] {
  const sorted = [...stops].sort((a, b) => a.order - b.order);
  if (
    fromIndex < 0 ||
    fromIndex >= sorted.length ||
    toIndex < 0 ||
    toIndex >= sorted.length ||
    fromIndex === toIndex
  ) {
    return sorted;
  }
  const updated = [...sorted];
  const [moved] = updated.splice(fromIndex, 1);
  updated.splice(toIndex, 0, moved);
  return normalizeStopOrders(updated);
}

export function updateStopInRoute(
  stops: TripStop[],
  stopId: string,
  patch: Partial<TripStop>
): TripStop[] {
  const sorted = [...stops].sort((a, b) => a.order - b.order);
  const updated = sorted.map((s) => {
    if (s.id !== stopId) return s;
    const merged = { ...s, ...patch };
    return {
      ...merged,
      stayDurationMinutes: computeStayDurationMinutes(merged.arrivalTime, merged.departureTime),
    };
  });
  return normalizeStopOrders(updated);
}

export function deleteStopFromRoute(stops: TripStop[], stopId: string): TripStop[] {
  const sorted = [...stops].sort((a, b) => a.order - b.order);
  return normalizeStopOrders(sorted.filter((s) => s.id !== stopId));
}

/**
 * Deterministic sequential timeline validator & leg travel duration calculator.
 */
export function validateStopTimeline(stops: TripStop[]): TimelineValidationResult {
  const sorted = [...stops].sort((a, b) => a.order - b.order);
  const errors: TimelineIssue[] = [];
  const warnings: TimelineIssue[] = [];
  const legs: RouteLegSummary[] = [];

  let totalTravelMinutes = 0;
  let totalStayMinutes = 0;

  for (let i = 0; i < sorted.length; i++) {
    const stop = sorted[i];
    const arrMs = Date.parse(stop.arrivalTime);
    const depMs = Date.parse(stop.departureTime);

    if (!stop.name.trim() || !stop.location.trim()) {
      errors.push({
        stopId: stop.id,
        stopName: stop.name || `Stop ${i + 1}`,
        severity: 'error',
        message: 'Stop name and location are required.',
      });
    }

    if (Number.isNaN(arrMs) || Number.isNaN(depMs)) {
      errors.push({
        stopId: stop.id,
        stopName: stop.name,
        severity: 'error',
        message: 'Arrival and departure date-times must be valid.',
      });
      continue;
    }

    if (depMs < arrMs) {
      errors.push({
        stopId: stop.id,
        stopName: stop.name,
        severity: 'error',
        message: `Departure (${formatLocalCompact(stop.departureTime)}) cannot be earlier than arrival (${formatLocalCompact(stop.arrivalTime)}).`,
      });
    } else {
      totalStayMinutes += Math.round((depMs - arrMs) / 60000);
    }

    if (stop.stopType === 'washroom' && depMs - arrMs > 90 * 60000) {
      warnings.push({
        stopId: stop.id,
        stopName: stop.name,
        severity: 'warning',
        message: `Washroom stop duration is ${formatDurationMinutes(Math.round((depMs - arrMs) / 60000))}. Verify if intended.`,
      });
    }

    if (i > 0) {
      const prev = sorted[i - 1];
      const prevDepMs = Date.parse(prev.departureTime);
      const travelMinutes = calculateTravelDurationMinutes(prev.departureTime, stop.arrivalTime);
      const legValid = !Number.isNaN(prevDepMs) && arrMs >= prevDepMs;

      if (!legValid) {
        errors.push({
          stopId: stop.id,
          stopName: stop.name,
          severity: 'error',
          message: `Arrives at ${stop.name} (${formatLocalCompact(stop.arrivalTime)}) before departing ${prev.name} (${formatLocalCompact(prev.departureTime)}).`,
        });
      } else {
        totalTravelMinutes += travelMinutes;
        if (travelMinutes === 0 && prev.location.toLowerCase() !== stop.location.toLowerCase()) {
          warnings.push({
            stopId: stop.id,
            stopName: stop.name,
            severity: 'warning',
            message: `0m transit time between ${prev.name} and ${stop.name}.`,
          });
        }
      }

      legs.push({
        fromStopId: prev.id,
        fromName: prev.name,
        toStopId: stop.id,
        toName: stop.name,
        travelMode: stop.travelMode,
        departureTime: prev.departureTime,
        arrivalTime: stop.arrivalTime,
        travelMinutes: Math.max(0, travelMinutes),
        isValid: legValid,
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    legs,
    totalTravelMinutes,
    totalStayMinutes,
  };
}

function formatLocalCompact(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function parseYmdUtcMs(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((ymd || '').trim());
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function addDaysToIsoDateTime(isoDateTime: string, deltaDays: number): string {
  if (deltaDays === 0) return isoDateTime;
  const match = /^(\d{4}-\d{2}-\d{2})(.*)$/.exec((isoDateTime || '').trim());
  if (!match) return isoDateTime;
  const baseMs = parseYmdUtcMs(match[1]);
  if (baseMs === null) return isoDateTime;
  const shifted = new Date(baseMs + deltaDays * 86400000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const nextYmd = `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
  return `${nextYmd}${match[2] || ''}`;
}

export function deriveTripDatesFromStops(
  stops: TripStop[],
  fallbackStartDate: string,
  fallbackEndDate: string
): { startDate: string; endDate: string } {
  const dates: string[] = [];
  for (const stop of stops) {
    const arrDay = (stop.arrivalTime || '').slice(0, 10);
    const depDay = (stop.departureTime || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(arrDay)) dates.push(arrDay);
    if (/^\d{4}-\d{2}-\d{2}$/.test(depDay)) dates.push(depDay);
  }
  if (dates.length === 0) {
    return {
      startDate: fallbackStartDate,
      endDate: fallbackEndDate >= fallbackStartDate ? fallbackEndDate : fallbackStartDate,
    };
  }
  dates.sort();
  const startDate = dates[0];
  const endDate = dates[dates.length - 1] >= startDate ? dates[dates.length - 1] : startDate;
  return { startDate, endDate };
}

export function shiftTripStopsByDates(
  stops: TripStop[],
  previousStartDate: string,
  nextStartDate: string
): TripStop[] {
  const prevMs = parseYmdUtcMs(previousStartDate);
  const nextMs = parseYmdUtcMs(nextStartDate);
  if (prevMs === null || nextMs === null || prevMs === nextMs) {
    return stops;
  }
  const deltaDays = Math.round((nextMs - prevMs) / 86400000);
  if (deltaDays === 0) return stops;

  const sorted = [...stops].sort((a, b) => a.order - b.order);
  const shifted = sorted.map((stop) => ({
    ...stop,
    arrivalTime: addDaysToIsoDateTime(stop.arrivalTime, deltaDays),
    departureTime: addDaysToIsoDateTime(stop.departureTime, deltaDays),
  }));
  return normalizeStopOrders(shifted);
}

export function findFinalDestinationStop(stops: TripStop[]): TripStop | null {
  const sorted = [...stops].sort((a, b) => a.order - b.order);
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i].stopType === 'destination') {
      return sorted[i];
    }
  }
  return null;
}

export function applyDestinationToStops(
  stops: TripStop[],
  tripId: string,
  nextDestination: string,
  endDate: string,
  newStopId?: string
): TripStop[] {
  const cleanDest = nextDestination.trim().slice(0, 120);
  if (!cleanDest) return stops;

  const shortLabel = cleanDest.split(',')[0].trim() || cleanDest;
  const sorted = [...stops].sort((a, b) => a.order - b.order);

  let targetIdx = -1;
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i].stopType === 'destination') {
      targetIdx = i;
      break;
    }
  }

  if (targetIdx >= 0) {
    const existing = sorted[targetIdx];
    const updated = sorted.map((stop, idx) =>
      idx === targetIdx
        ? {
            ...stop,
            location: cleanDest,
            name: `${shortLabel} Arrival`.slice(0, 120),
            notes:
              stop.location.trim().toLowerCase() === cleanDest.toLowerCase()
                ? stop.notes
                : 'Updated final trip destination.',
          }
        : stop
    );
    void existing;
    return normalizeStopOrders(updated);
  }

  const lastStop = sorted[sorted.length - 1];
  const fallbackArrival = `${endDate}T12:00`;
  const fallbackDeparture = `${endDate}T18:00`;
  const lastDepMs = lastStop ? Date.parse(lastStop.departureTime) : NaN;
  const endDayArrMs = Date.parse(fallbackArrival);

  let arrivalTime = fallbackArrival;
  let departureTime = fallbackDeparture;
  if (!Number.isNaN(lastDepMs) && !Number.isNaN(endDayArrMs) && lastDepMs >= endDayArrMs) {
    arrivalTime = new Date(lastDepMs + 2 * 60 * 60000).toISOString().slice(0, 16);
    departureTime = new Date(lastDepMs + 6 * 60 * 60000).toISOString().slice(0, 16);
  }

  const createdStop: TripStop = {
    id:
      newStopId ||
      `stop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    tripId,
    order: sorted.length,
    name: `${shortLabel} Arrival`.slice(0, 120),
    location: cleanDest,
    stopType: 'destination',
    travelMode: lastStop?.travelMode ?? 'car',
    arrivalTime,
    departureTime,
    stayDurationMinutes: computeStayDurationMinutes(arrivalTime, departureTime),
    notes: 'Final trip destination.',
  };

  return normalizeStopOrders([...sorted, createdStop]);
}
