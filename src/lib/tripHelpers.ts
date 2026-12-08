import { GenderOption, Trip, TripBundle } from '../types/trip';

const APP_ADMIN_EMAIL = 'aanyadubey6506@gmail.com';

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function makeJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'TRP';
  for (let i = 0; i < 5; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function shortPlaceName(place: string): string {
  return (place || '').split(',')[0].trim() || place;
}

export function canDeleteTrip(
  trip: Trip,
  isCloudMode: boolean,
  currentUserId?: string,
  currentUserEmail?: string | null
): boolean {
  if (!isCloudMode) return true;
  return trip.ownerId === currentUserId || currentUserEmail === APP_ADMIN_EMAIL;
}

export function addDaysYmd(ymd: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) return '2026-12-20';
  const ms =
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) +
    days * 86400000;
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function formatAppErrorMessage(
  err: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw.trim()) return fallback;
  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as {
        error?: unknown;
        operationType?: unknown;
        path?: unknown;
      };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        const op = typeof parsed.operationType === 'string' ? parsed.operationType : '';
        return op ? `${parsed.error} (during ${op})` : parsed.error;
      }
    } catch {
      // Keep original string below if not valid JSON
    }
  }
  return raw;
}

export function buildNewSandboxBundle(data: {
  name: string;
  adminName: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  baseCurrency: string;
  adminGender: GenderOption;
}): TripBundle {
  const tripId = makeSafeId('trip');
  const joinCode = makeJoinCode();
  const adminUid = makeSafeId('admin');
  const resolvedAdminName = data.adminName.trim() || 'Trip Admin';

  return {
    trip: {
      id: tripId,
      name: data.name,
      origin: data.origin,
      destination: data.destination,
      startDate: data.startDate,
      endDate: data.endDate,
      baseCurrency: data.baseCurrency,
      status: 'active',
      joinCode,
      ownerId: adminUid,
      memberUids: [adminUid],
    },
    members: [
      {
        id: makeSafeId('mem'),
        tripId,
        name: resolvedAdminName,
        role: 'admin',
        gender: data.adminGender,
        joinedAt: `${data.startDate}T08:00`,
        leftAt: '',
        isActive: true,
        linkedUid: adminUid,
        luxuryTier: 'standard',
        foodPreference: 'veg',
        extraCost: 0,
      },
    ],
    stops: [
      {
        id: makeSafeId('stop'),
        tripId,
        order: 0,
        name: `${data.origin} Departure`,
        location: data.origin,
        stopType: 'origin',
        travelMode: 'car',
        arrivalTime: `${data.startDate}T08:00`,
        departureTime: `${data.startDate}T08:30`,
        stayDurationMinutes: 30,
        notes: 'Trip starting point.',
      },
      {
        id: makeSafeId('stop'),
        tripId,
        order: 1,
        name: `${data.destination} Arrival`,
        location: data.destination,
        stopType: 'destination',
        travelMode: 'car',
        arrivalTime: `${data.endDate}T12:00`,
        departureTime: `${data.endDate}T18:00`,
        stayDurationMinutes: 360,
        notes: 'Final trip destination.',
      },
    ],
    expenses: [],
  };
}
