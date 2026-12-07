import { Trip, TripStop } from '../types/trip';

const CALENDAR_EVENTS_BASE = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

export class CalendarAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CalendarAuthError';
  }
}

export interface GoogleCalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  startIso: string;
  endIso: string;
  isAllDay: boolean;
  tripSplitTripId?: string;
  tripSplitStopId?: string;
}

export interface CalendarScheduleSnapshot {
  timeZone: string;
  calendarSummary: string;
  events: GoogleCalendarEventItem[];
  syncedAtIso: string;
}

export interface PlannedCalendarSyncItem {
  action: 'create' | 'update';
  stop: TripStop;
  existingEventId?: string;
  summary: string;
  startDateTime: string;
  endDateTime: string;
  location: string;
}

export interface CalendarSyncPlan {
  timeZone: string;
  items: PlannedCalendarSyncItem[];
  createCount: number;
  updateCount: number;
}

function getTimeZoneOffsetString(dateTimeInput: string, timeZone: string): string {
  try {
    const clean = dateTimeInput.slice(0, 16);
    const probe = new Date(`${clean}:00Z`);
    if (Number.isNaN(probe.getTime())) return 'Z';
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'longOffset',
    }).formatToParts(probe);
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT';
    if (tzPart === 'GMT' || tzPart === 'UTC') return '+00:00';
    const match = /^GMT([+-]\d{2}:\d{2})$/.exec(tzPart);
    return match ? match[1] : 'Z';
  } catch {
    return 'Z';
  }
}

function toRfc3339InTimeZone(isoLocalLike: string, timeZone: string, fallbackMinutesOffset = 0): string {
  const clean = (isoLocalLike || '').slice(0, 16);
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(clean);
  let target = clean;
  if (!match) {
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoLocalLike || '');
    target = dateOnly ? `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}T09:00` : '2026-12-10T09:00';
  }
  if (fallbackMinutesOffset !== 0) {
    const baseMs = Date.parse(`${target}:00Z`);
    if (!Number.isNaN(baseMs)) {
      target = new Date(baseMs + fallbackMinutesOffset * 60000).toISOString().slice(0, 16);
    }
  }
  const offset = getTimeZoneOffsetString(target, timeZone);
  return `${target}:00${offset}`;
}

function sanitizeSafeHttpsUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

async function calendarFetchJson(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new CalendarAuthError(
      'Google Calendar permission expired or missing. Please reconnect Google Calendar.'
    );
  }

  if (res.status === 204) {
    return {};
  }

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const errObj = data.error as { message?: string } | undefined;
    throw new Error(errObj?.message || `Google Calendar request failed (${res.status}).`);
  }
  return data;
}

export async function fetchCalendarTripSchedule(
  accessToken: string,
  tripStartDate: string,
  tripEndDate: string
): Promise<CalendarScheduleSnapshot> {
  const startMs = Date.parse(`${tripStartDate.slice(0, 10)}T00:00:00Z`);
  const endMs = Date.parse(`${tripEndDate.slice(0, 10)}T23:59:59Z`);

  const timeMin = Number.isNaN(startMs)
    ? new Date(Date.now() - 86400000).toISOString()
    : new Date(startMs - 86400000).toISOString();
  const timeMax = Number.isNaN(endMs)
    ? new Date(Date.now() + 14 * 86400000).toISOString()
    : new Date(endMs + 2 * 86400000).toISOString();

  const params = new URLSearchParams({
    timeMin,
    timeMax,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '100',
  });

  const data = await calendarFetchJson(
    `${CALENDAR_EVENTS_BASE}?${params.toString()}`,
    accessToken
  );

  const timeZone =
    typeof data.timeZone === 'string' && data.timeZone.trim()
      ? data.timeZone.trim()
      : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const calendarSummary =
    typeof data.summary === 'string' && data.summary.trim()
      ? data.summary.trim()
      : 'Primary Calendar';

  const rawItems = Array.isArray(data.items) ? data.items : [];
  const events: GoogleCalendarEventItem[] = rawItems.map((raw) => {
    const item = raw as Record<string, unknown>;
    const startObj = (item.start || {}) as { dateTime?: string; date?: string };
    const endObj = (item.end || {}) as { dateTime?: string; date?: string };
    const ext = (item.extendedProperties || {}) as {
      private?: { tripSplitTripId?: string; tripSplitStopId?: string };
    };

    const isAllDay = Boolean(startObj.date && !startObj.dateTime);
    const startIso = startObj.dateTime || (startObj.date ? `${startObj.date}T09:00` : '');
    const endIso = endObj.dateTime || (endObj.date ? `${endObj.date}T17:00` : startIso);

    return {
      id: String(item.id || ''),
      summary: typeof item.summary === 'string' && item.summary ? item.summary : '(Untitled event)',
      description: typeof item.description === 'string' ? item.description : undefined,
      location: typeof item.location === 'string' ? item.location : undefined,
      htmlLink: sanitizeSafeHttpsUrl(item.htmlLink),
      startIso,
      endIso,
      isAllDay,
      tripSplitTripId: ext.private?.tripSplitTripId,
      tripSplitStopId: ext.private?.tripSplitStopId,
    };
  });

  return {
    timeZone,
    calendarSummary,
    events,
    syncedAtIso: new Date().toISOString(),
  };
}

export function buildCalendarSyncPlan(
  trip: Trip,
  stops: TripStop[],
  existingEvents: GoogleCalendarEventItem[],
  timeZone: string
): CalendarSyncPlan {
  const sortedStops = [...stops].sort((a, b) => a.order - b.order);
  const existingByStopId = new Map<string, GoogleCalendarEventItem>();
  for (const ev of existingEvents) {
    if (ev.tripSplitTripId === trip.id && ev.tripSplitStopId) {
      existingByStopId.set(ev.tripSplitStopId, ev);
    }
  }

  let createCount = 0;
  let updateCount = 0;

  const items: PlannedCalendarSyncItem[] = sortedStops.map((stop) => {
    const existing = existingByStopId.get(stop.id);
    const action: 'create' | 'update' = existing ? 'update' : 'create';
    if (action === 'create') createCount += 1;
    else updateCount += 1;

    const startDateTime = toRfc3339InTimeZone(stop.arrivalTime, timeZone);
    const arrMs = Date.parse(`${stop.arrivalTime.slice(0, 16)}:00Z`);
    const depMs = Date.parse(`${stop.departureTime.slice(0, 16)}:00Z`);
    const needsMinimumDuration =
      Number.isNaN(arrMs) || Number.isNaN(depMs) || depMs <= arrMs;

    const endDateTime = needsMinimumDuration
      ? toRfc3339InTimeZone(stop.arrivalTime, timeZone, 30)
      : toRfc3339InTimeZone(stop.departureTime, timeZone);

    return {
      action,
      stop,
      existingEventId: existing?.id,
      summary: `${trip.name}: ${stop.name}`,
      startDateTime,
      endDateTime,
      location: stop.location,
    };
  });

  return {
    timeZone,
    items,
    createCount,
    updateCount,
  };
}

export async function applyCalendarSyncPlan(
  accessToken: string,
  trip: Trip,
  plan: CalendarSyncPlan
): Promise<{ created: number; updated: number }> {
  let created = 0;
  let updated = 0;

  for (const item of plan.items) {
    const payload = {
      summary: item.summary,
      location: item.location,
      description: [
        `TripSplit stop (${item.stop.stopType}) via ${item.stop.travelMode}`,
        item.stop.notes ? `Notes: ${item.stop.notes}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      start: {
        dateTime: item.startDateTime,
        timeZone: plan.timeZone,
      },
      end: {
        dateTime: item.endDateTime,
        timeZone: plan.timeZone,
      },
      extendedProperties: {
        private: {
          tripSplitTripId: trip.id,
          tripSplitStopId: item.stop.id,
        },
      },
    };

    if (item.action === 'update' && item.existingEventId) {
      await calendarFetchJson(
        `${CALENDAR_EVENTS_BASE}/${encodeURIComponent(item.existingEventId)}`,
        accessToken,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      );
      updated += 1;
    } else {
      await calendarFetchJson(CALENDAR_EVENTS_BASE, accessToken, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      created += 1;
    }
  }

  return { created, updated };
}

export async function deleteSyncedCalendarEvents(
  accessToken: string,
  eventsToDelete: GoogleCalendarEventItem[]
): Promise<number> {
  let deleted = 0;
  for (const ev of eventsToDelete) {
    if (!ev.id) continue;
    await calendarFetchJson(
      `${CALENDAR_EVENTS_BASE}/${encodeURIComponent(ev.id)}`,
      accessToken,
      { method: 'DELETE' }
    );
    deleted += 1;
  }
  return deleted;
}
