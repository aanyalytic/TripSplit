import { Trip, TripStop } from '../types/trip';

export interface TripDayWeatherPlan {
  dayNumber: number;
  dateKey: string; // YYYY-MM-DD
  dateLabel: string;
  stopName: string;
  locationQuery: string;
  shortLocation: string;
}

const STOP_PRIORITY: Record<TripStop['stopType'], number> = {
  destination: 6,
  sightseeing: 5,
  hotel: 4,
  restaurant: 3,
  custom: 2,
  origin: 1,
  washroom: 0,
};

function parseYmdUtcMs(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((ymd || '').trim());
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function formatShortDayLabel(utcMs: number): string {
  return new Date(utcMs).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function toYmdUtc(utcMs: number): string {
  const d = new Date(utcMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function shortenLocationLabel(location: string): string {
  const trimmed = (location || '').trim();
  if (!trimmed) return 'Destination';
  const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]}, ${parts[1]}`;
  }
  return parts[0] || trimmed;
}

/**
 * Deterministically maps each day of a multi-stop trip (Day 1..N) to the
 * primary stop/city location where travelers spend that day.
 */
export function buildTripDayWeatherPlans(
  trip: Trip,
  stops: TripStop[],
  maxDays = 31
): TripDayWeatherPlan[] {
  const startMs = parseYmdUtcMs(trip.startDate);
  const endMs = parseYmdUtcMs(trip.endDate);
  if (startMs === null || endMs === null) return [];

  const totalDays = Math.min(
    maxDays,
    Math.max(1, Math.round((endMs - startMs) / 86400000) + 1)
  );

  const sortedStops = [...stops].sort((a, b) => a.order - b.order);
  const scenicStops = sortedStops.filter((s) => s.stopType !== 'washroom');
  const candidateStops = scenicStops.length > 0 ? scenicStops : sortedStops;

  const plans: TripDayWeatherPlan[] = [];

  for (let i = 0; i < totalDays; i += 1) {
    const dayMs = startMs + i * 86400000;
    const dateKey = toYmdUtc(dayMs);
    const dateLabel = formatShortDayLabel(dayMs);

    // 1. Stops whose arrival..departure span covers this date
    const coveringStops = candidateStops.filter((s) => {
      const arrDay = (s.arrivalTime || '').slice(0, 10);
      const depDay = (s.departureTime || '').slice(0, 10);
      if (!arrDay || !depDay) return false;
      return arrDay <= dateKey && depDay >= dateKey;
    });

    let chosenStop: TripStop | null = null;
    if (coveringStops.length > 0) {
      // Prefer the primary overnight stay / sightseeing / destination stop for the day
      chosenStop = [...coveringStops].sort((a, b) => {
        const diff = STOP_PRIORITY[b.stopType] - STOP_PRIORITY[a.stopType];
        if (diff !== 0) return diff;
        return b.stayDurationMinutes - a.stayDurationMinutes;
      })[0];
    } else if (candidateStops.length > 0) {
      // 2. Transit day fallback: next upcoming stop on/after this date, else closest prior stop
      const nextStop = candidateStops.find(
        (s) => (s.arrivalTime || '').slice(0, 10) >= dateKey
      );
      chosenStop = nextStop ?? candidateStops[candidateStops.length - 1];
    }

    const locationQuery =
      (chosenStop?.location || '').trim() ||
      (i === 0 ? trip.origin : trip.destination);
    const stopName = (chosenStop?.name || '').trim() || locationQuery;

    plans.push({
      dayNumber: i + 1,
      dateKey,
      dateLabel,
      stopName,
      locationQuery,
      shortLocation: shortenLocationLabel(locationQuery),
    });
  }

  return plans;
}
