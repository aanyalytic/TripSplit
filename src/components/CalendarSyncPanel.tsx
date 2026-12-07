import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Plus,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { Trip, TripStop } from '../types/trip';
import {
  applyCalendarSyncPlan,
  buildCalendarSyncPlan,
  CalendarAuthError,
  CalendarScheduleSnapshot,
  CalendarSyncPlan,
  deleteSyncedCalendarEvents,
  fetchCalendarTripSchedule,
  GoogleCalendarEventItem,
} from '../services/calendarService';
import { addStopToRoute } from '../lib/routeEngine';
import { makeSafeId } from '../services/tripService';
import { GoogleSignInButton } from './GoogleSignInButton';

interface CalendarSyncPanelProps {
  trip: Trip;
  stops: TripStop[];
  isClosed: boolean;
  calendarToken: string | null;
  activeTimeZone: string;
  onConnectCalendar: () => Promise<string | null>;
  onCalendarTokenExpired: () => void;
  onTimeZoneSynced: (timeZone: string) => void;
  onSaveStops: (nextStops: TripStop[]) => Promise<void>;
  compact?: boolean;
}

type PendingConfirmation =
  | { kind: 'sync'; plan: CalendarSyncPlan }
  | { kind: 'delete'; events: GoogleCalendarEventItem[] };

export function CalendarSyncPanel({
  trip,
  stops,
  isClosed,
  calendarToken,
  activeTimeZone,
  onConnectCalendar,
  onCalendarTokenExpired,
  onTimeZoneSynced,
  onSaveStops,
  compact = false,
}: CalendarSyncPanelProps) {
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [schedule, setSchedule] = useState<CalendarScheduleSnapshot | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);

  const loadSchedule = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride || calendarToken;
      if (!token) return;
      setLoading(true);
      setErrorMsg(null);
      try {
        const snap = await fetchCalendarTripSchedule(token, trip.startDate, trip.endDate);
        setSchedule(snap);
        onTimeZoneSynced(snap.timeZone);
      } catch (err) {
        if (err instanceof CalendarAuthError) {
          onCalendarTokenExpired();
        }
        setErrorMsg(err instanceof Error ? err.message : 'Unable to read Google Calendar.');
      } finally {
        setLoading(false);
      }
    },
    [calendarToken, trip.startDate, trip.endDate, onCalendarTokenExpired, onTimeZoneSynced]
  );

  useEffect(() => {
    if (calendarToken) {
      void loadSchedule(calendarToken);
    } else {
      setSchedule(null);
    }
  }, [calendarToken, trip.id, trip.startDate, trip.endDate, loadSchedule]);

  const handleConnect = async () => {
    setConnecting(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const token = await onConnectCalendar();
      if (token) {
        await loadSchedule(token);
      } else {
        setErrorMsg('Google sign-in succeeded, but Calendar permission was not granted.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to connect Google Calendar.');
    } finally {
      setConnecting(false);
    }
  };

  const handleRequestSyncToCalendar = () => {
    if (!calendarToken) return;
    const tz = schedule?.timeZone || activeTimeZone;
    const plan = buildCalendarSyncPlan(trip, stops, schedule?.events || [], tz);
    if (plan.items.length === 0) {
      setErrorMsg('Add at least one route stop before syncing to Google Calendar.');
      return;
    }
    setPendingConfirm({ kind: 'sync', plan });
  };

  const handleRequestDeleteSynced = () => {
    if (!schedule) return;
    const syncedEvents = schedule.events.filter((ev) => ev.tripSplitTripId === trip.id);
    if (syncedEvents.length === 0) {
      setErrorMsg('No synced TripSplit events found on Google Calendar for this trip.');
      return;
    }
    setPendingConfirm({ kind: 'delete', events: syncedEvents });
  };

  const handleConfirmPendingAction = async () => {
    if (!pendingConfirm || !calendarToken) return;
    setMutating(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (pendingConfirm.kind === 'sync') {
        const res = await applyCalendarSyncPlan(calendarToken, trip, pendingConfirm.plan);
        setStatusMsg(
          `Synced to Google Calendar (${res.created} created, ${res.updated} updated).`
        );
      } else {
        const removed = await deleteSyncedCalendarEvents(calendarToken, pendingConfirm.events);
        setStatusMsg(`Removed ${removed} TripSplit event(s) from Google Calendar.`);
      }
      setPendingConfirm(null);
      await loadSchedule(calendarToken);
    } catch (err) {
      if (err instanceof CalendarAuthError) {
        onCalendarTokenExpired();
      }
      setErrorMsg(err instanceof Error ? err.message : 'Calendar update failed.');
      setPendingConfirm(null);
    } finally {
      setMutating(false);
    }
  };

  const handleImportEventAsStop = async (ev: GoogleCalendarEventItem) => {
    if (isClosed) return;
    setMutating(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const arrivalIso = ev.startIso.slice(0, 16);
      const depIso = ev.endIso.slice(0, 16) || arrivalIso;
      const newStop: TripStop = {
        id: makeSafeId('stop'),
        tripId: trip.id,
        order: stops.length,
        name: ev.summary.slice(0, 120),
        location: (ev.location || ev.summary).slice(0, 160),
        stopType: 'custom',
        travelMode: 'car',
        arrivalTime: arrivalIso.includes('T') ? arrivalIso : `${trip.startDate}T09:00`,
        departureTime: depIso.includes('T') ? depIso : `${trip.startDate}T11:00`,
        stayDurationMinutes: 0,
        notes: 'Imported from Google Calendar.',
      };
      const nextStops = addStopToRoute(stops, newStop);
      await onSaveStops(nextStops);
      setStatusMsg(`Imported "${ev.summary}" into TripSplit route stops.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to import event as stop.');
    } finally {
      setMutating(false);
    }
  };

  const syncedTripEvents =
    schedule?.events.filter((ev) => ev.tripSplitTripId === trip.id) ?? [];
  const otherEvents =
    schedule?.events.filter((ev) => ev.tripSplitTripId !== trip.id) ?? [];

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Calendar className="w-5 h-5 ts-accent-text shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Google Calendar &amp; Time Sync
            </h3>
            <p className="text-xs text-slate-500">
              {schedule
                ? `Synced with ${schedule.calendarSummary} · Time zone: ${schedule.timeZone}`
                : 'Sync your Google Calendar events and time zone to keep stops and dates aligned.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!calendarToken ? (
            <GoogleSignInButton
              compact
              disabled={connecting}
              label={connecting ? 'Connecting...' : 'Connect Google Calendar'}
              onClick={() => void handleConnect()}
            />
          ) : (
            <>
              <button
                type="button"
                disabled={loading || mutating}
                onClick={() => void loadSchedule()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg min-h-[36px] ts-press"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                disabled={loading || mutating || stops.length === 0}
                onClick={handleRequestSyncToCalendar}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white ts-accent-bg ts-press disabled:opacity-50 rounded-lg min-h-[36px]"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                Sync Stops to Calendar
              </button>
              {syncedTripEvents.length > 0 && (
                <button
                  type="button"
                  disabled={loading || mutating}
                  onClick={handleRequestDeleteSynced}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 disabled:opacity-50 rounded-lg min-h-[36px] ts-press"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear Synced ({syncedTripEvents.length})
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusMsg && (
        <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-xs text-green-900 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-green-700 shrink-0 mt-0.5" />
          <span>{statusMsg}</span>
        </div>
      )}

      {calendarToken && schedule && !compact && (
        <div className="border-t border-slate-100 pt-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="font-medium text-slate-800">
              Calendar Window ({trip.startDate} – {trip.endDate})
            </span>
            <span className="font-mono tabular-nums text-[11px] text-slate-500 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {syncedTripEvents.length} synced stop(s) · {otherEvents.length} other calendar event(s)
            </span>
          </div>

          {schedule.events.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              No Google Calendar events found during these trip dates. Click &ldquo;Sync Stops to Calendar&rdquo; to publish your route itinerary.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-56 overflow-y-auto">
              {schedule.events.map((ev) => {
                const isTripSplit = ev.tripSplitTripId === trip.id;
                return (
                  <div
                    key={ev.id}
                    className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-slate-900 truncate">{ev.summary}</span>
                        <span className="text-[11px] text-slate-500">
                          {isTripSplit ? '· Synced from TripSplit' : '· Google Calendar'}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 truncate">
                        {ev.startIso.slice(0, 16).replace('T', ' ')}
                        {ev.location ? ` · ${ev.location}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {!isTripSplit && !isClosed && (
                        <button
                          type="button"
                          disabled={mutating}
                          onClick={() => void handleImportEventAsStop(ev)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium ts-accent-text ts-soft-surface border hover:opacity-90 rounded-md ts-press"
                        >
                          <Plus className="w-3 h-3" />
                          Add as Stop
                        </button>
                      )}
                      {ev.htmlLink && (
                        <a
                          href={ev.htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                        >
                          Open
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Mandatory User Confirmation Dialog before mutating Google Calendar */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[88vh] overflow-y-auto shadow-xl tab-panel-enter">
            <h4 className="text-base font-semibold text-slate-900">
              {pendingConfirm.kind === 'sync'
                ? 'Confirm Google Calendar Sync'
                : 'Confirm Removing Synced Events'}
            </h4>

            <p className="text-xs text-slate-600 leading-relaxed">
              {pendingConfirm.kind === 'sync'
                ? `This will create ${pendingConfirm.plan.createCount} new event(s) and update ${pendingConfirm.plan.updateCount} existing event(s) on your primary Google Calendar (${pendingConfirm.plan.timeZone}).`
                : `Are you sure you want to permanently delete ${pendingConfirm.events.length} TripSplit event(s) from your primary Google Calendar? This action cannot be undone.`}
            </p>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-60 overflow-y-auto text-xs">
              {pendingConfirm.kind === 'sync'
                ? pendingConfirm.plan.items.map((item) => (
                    <div key={item.stop.id} className="px-3.5 py-2.5 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900">{item.summary}</span>
                        <span
                          className={`text-[11px] font-medium ${
                            item.action === 'create' ? 'ts-accent-text' : 'text-amber-700'
                          }`}
                        >
                          {item.action === 'create' ? 'New event' : 'Update existing'}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {item.startDateTime.slice(0, 16).replace('T', ' ')} →{' '}
                        {item.endDateTime.slice(0, 16).replace('T', ' ')} · {item.location}
                      </p>
                    </div>
                  ))
                : pendingConfirm.events.map((ev) => (
                    <div key={ev.id} className="px-3.5 py-2.5 space-y-0.5">
                      <span className="font-medium text-slate-900 block">{ev.summary}</span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 block">
                        {ev.startIso.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                  ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={mutating}
                onClick={() => setPendingConfirm(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg min-h-[38px] ts-press"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={mutating}
                onClick={() => void handleConfirmPendingAction()}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-lg min-h-[38px] ts-press ${
                  pendingConfirm.kind === 'delete'
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'ts-accent-bg'
                }`}
              >
                {mutating
                  ? 'Updating Calendar...'
                  : pendingConfirm.kind === 'sync'
                  ? 'Confirm & Sync Events'
                  : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
