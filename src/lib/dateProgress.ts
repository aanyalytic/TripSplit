import { Trip, TripStop } from '../types/trip';

export type TripDatePhase = 'upcoming' | 'active' | 'completed';
export type StopLiveStatus = 'completed' | 'active' | 'upcoming';

export interface LiveClockSnapshot {
  nowMs: number;
  todayDateKey: string; // YYYY-MM-DD in target timeZone
  localDateTimeInput: string; // YYYY-MM-DDTHH:mm in target timeZone
  formattedDate: string;
  formattedTime: string;
  timeZoneLabel: string;
}

export interface StopLiveSchedule {
  stopId: string;
  status: StopLiveStatus;
  relativeLabel: string;
}

export interface TripDateProgress {
  phase: TripDatePhase;
  todayDateKey: string;
  totalDays: number;
  currentDay: number; // 0 if upcoming, 1..totalDays if active, totalDays if completed
  daysPassed: number; // 0 if upcoming, currentDay - 1 if active, totalDays if completed
  daysUntilStart: number;
  daysSinceEnd: number;
  daysRemaining: number;
  progressPercent: number;
  headline: string;
  subline: string;
  activeStop: TripStop | null;
  nextStop: TripStop | null;
  stopStatuses: Record<string, StopLiveSchedule>;
}

export function getBrowserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function getZonedParts(date: Date, timeZone: string): {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  tzShort: string;
} {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZoneName: 'short',
    });
    const parts = formatter.formatToParts(date);
    const map = new Map(parts.map((p) => [p.type, p.value]));
    const hourRaw = map.get('hour') || '00';
    return {
      year: map.get('year') || '2026',
      month: map.get('month') || '01',
      day: map.get('day') || '01',
      hour: hourRaw === '24' ? '00' : hourRaw,
      minute: map.get('minute') || '00',
      tzShort: map.get('timeZoneName') || timeZone,
    };
  } catch {
    const pad = (n: number) => String(n).padStart(2, '0');
    return {
      year: String(date.getFullYear()),
      month: pad(date.getMonth() + 1),
      day: pad(date.getDate()),
      hour: pad(date.getHours()),
      minute: pad(date.getMinutes()),
      tzShort: 'Local',
    };
  }
}

export function getLiveClockSnapshot(nowMs: number, timeZone: string): LiveClockSnapshot {
  const d = new Date(nowMs);
  const parts = getZonedParts(d, timeZone);
  const todayDateKey = `${parts.year}-${parts.month}-${parts.day}`;
  const localDateTimeInput = `${todayDateKey}T${parts.hour}:${parts.minute}`;

  let formattedDate = todayDateKey;
  let formattedTime = `${parts.hour}:${parts.minute}`;
  try {
    formattedDate = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(d);
    formattedTime = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
    }).format(d);
  } catch {
    // Fallback strings already set
  }

  return {
    nowMs,
    todayDateKey,
    localDateTimeInput,
    formattedDate,
    formattedTime,
    timeZoneLabel: `${timeZone} (${parts.tzShort})`,
  };
}

function parseYmdUtcMs(ymd: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd || '');
  if (!m) return Date.UTC(2026, 0, 1);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function clampDateToTripRange(
  dateKey: string,
  tripStartDate: string,
  tripEndDate: string
): string {
  const start = tripStartDate.slice(0, 10);
  const end = tripEndDate.slice(0, 10);
  if (dateKey < start) return start;
  if (dateKey > end) return end;
  return dateKey;
}

function formatCountdown(diffMs: number): string {
  const totalMinutes = Math.max(1, Math.round(diffMs / 60000));
  if (totalMinutes < 60) {
    return `in ${totalMinutes}m`;
  }
  const hours = Math.floor(totalMinutes / 60);
  if (hours < 48) {
    const mins = totalMinutes % 60;
    return mins > 0 ? `in ${hours}h ${mins}m` : `in ${hours}h`;
  }
  const days = Math.round(hours / 24);
  return `in ${days} ${days === 1 ? 'day' : 'days'}`;
}

/**
 * Compares a stop timestamp string (YYYY-MM-DDTHH:mm in trip/calendar timezone)
 * against the current zoned date-time string (YYYY-MM-DDTHH:mm) so timezone shifts
 * from Google Calendar immediately update stop statuses without local browser offset drift.
 */
function zonedIsoMinutes(isoLike: string): number {
  const clean = (isoLike || '').slice(0, 16);
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(clean);
  if (!m) return Number.NaN;
  return Math.floor(
    Date.UTC(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      Number(m[4] ?? '0'),
      Number(m[5] ?? '0')
    ) / 60000
  );
}

export function computeTripDateProgress(
  trip: Trip,
  stops: TripStop[],
  nowMs: number,
  timeZone: string
): TripDateProgress {
  const clock = getLiveClockSnapshot(nowMs, timeZone);
  const todayMs = parseYmdUtcMs(clock.todayDateKey);
  const startMs = parseYmdUtcMs(trip.startDate);
  const endMs = parseYmdUtcMs(trip.endDate);

  const totalDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);

  let phase: TripDatePhase = 'active';
  let currentDay = 1;
  let daysPassed = 0;
  let daysUntilStart = 0;
  let daysSinceEnd = 0;
  let daysRemaining = 0;
  let progressPercent = 0;
  let headline = '';
  let subline = '';

  if (todayMs < startMs) {
    phase = 'upcoming';
    currentDay = 0;
    daysPassed = 0;
    daysUntilStart = Math.max(1, Math.round((startMs - todayMs) / 86400000));
    daysRemaining = totalDays;
    progressPercent = 0;
    headline = `Starts in ${daysUntilStart} ${daysUntilStart === 1 ? 'day' : 'days'}`;
    subline = `Trip begins ${trip.startDate.slice(0, 10)} (${totalDays}-day itinerary)`;
  } else if (todayMs > endMs) {
    phase = 'completed';
    currentDay = totalDays;
    daysPassed = totalDays;
    daysSinceEnd = Math.max(1, Math.round((todayMs - endMs) / 86400000));
    daysRemaining = 0;
    progressPercent = 100;
    headline = `Ended ${daysSinceEnd} ${daysSinceEnd === 1 ? 'day' : 'days'} ago`;
    subline = `Completed ${totalDays}-day itinerary (${trip.startDate} – ${trip.endDate})`;
  } else {
    phase = 'active';
    currentDay = Math.min(totalDays, Math.max(1, Math.round((todayMs - startMs) / 86400000) + 1));
    daysPassed = Math.max(0, currentDay - 1);
    daysRemaining = Math.max(0, totalDays - daysPassed);
    progressPercent = Math.round((daysPassed / totalDays) * 100);
    headline = `Day ${currentDay} of ${totalDays}`;
    subline =
      currentDay === totalDays
        ? 'Final day of trip'
        : `${totalDays - currentDay} ${totalDays - currentDay === 1 ? 'day' : 'days'} remaining after today`;
  }

  const nowZonedMins = zonedIsoMinutes(clock.localDateTimeInput);
  const sortedStops = [...stops].sort((a, b) => a.order - b.order);
  const stopStatuses: Record<string, StopLiveSchedule> = {};
  let activeStop: TripStop | null = null;
  let nextStop: TripStop | null = null;

  for (const stop of sortedStops) {
    const arrMins = zonedIsoMinutes(stop.arrivalTime);
    const depMins = zonedIsoMinutes(stop.departureTime);

    if (Number.isNaN(arrMins) || Number.isNaN(depMins) || Number.isNaN(nowZonedMins)) {
      stopStatuses[stop.id] = {
        stopId: stop.id,
        status: 'upcoming',
        relativeLabel: 'Scheduled',
      };
      continue;
    }

    if (nowZonedMins > depMins) {
      stopStatuses[stop.id] = {
        stopId: stop.id,
        status: 'completed',
        relativeLabel: 'Completed',
      };
    } else if (nowZonedMins >= arrMins && nowZonedMins <= depMins) {
      stopStatuses[stop.id] = {
        stopId: stop.id,
        status: 'active',
        relativeLabel: 'Current stop now',
      };
      if (!activeStop) activeStop = stop;
    } else {
      const diffMs = (arrMins - nowZonedMins) * 60000;
      stopStatuses[stop.id] = {
        stopId: stop.id,
        status: 'upcoming',
        relativeLabel: `Upcoming (${formatCountdown(diffMs)})`,
      };
      if (!nextStop) nextStop = stop;
    }
  }

  return {
    phase,
    todayDateKey: clock.todayDateKey,
    totalDays,
    currentDay,
    daysPassed,
    daysUntilStart,
    daysSinceEnd,
    daysRemaining,
    progressPercent,
    headline,
    subline,
    activeStop,
    nextStop,
    stopStatuses,
  };
}
