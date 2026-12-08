import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Calendar,
  CheckCircle2,
  Clock,
  CloudSun,
  Coffee,
  Edit3,
  MapPin,
  Plus,
  Route,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { StopType, TravelMode, Trip, TripStop } from '../types/trip';
import {
  addStopToRoute,
  deleteStopFromRoute,
  formatDurationMinutes,
  insertStopBetween,
  reorderStops,
  shiftTripStopsByDates,
  TRAVEL_MODE_LABELS,
  updateStopInRoute,
  validateStopTimeline,
} from '../lib/routeEngine';
import { WeatherTheme } from '../lib/weatherTheme';
import { makeSafeId } from '../services/tripService';
import { formatTemp } from '../services/weatherService';
import { computeTripDateProgress } from '../lib/dateProgress';
import { TripWeatherState } from './TripWeatherLoader';
import { AccessibleModal } from './AccessibleModal';
import { LocationAutocompleteInput } from './LocationAutocompleteInput';
import { OsmRouteLegMetric, OsmRouteMapPanel } from './OsmRouteMapPanel';

type RouteSubTab = 'stops' | 'schedule';

interface RoutePlannerViewProps {
  trip: Trip;
  stops: TripStop[];
  isClosed: boolean;
  nowMs: number;
  activeTimeZone: string;
  weatherState?: TripWeatherState | null;
  weatherTheme: WeatherTheme;
  onSaveStops: (nextStops: TripStop[]) => Promise<void>;
  onUpdateTripDates: (startDate: string, endDate: string, nextStops?: TripStop[]) => Promise<void>;
  onUpdateTripDestination: (destination: string) => Promise<void>;
}

const STOP_TYPE_LABELS: Record<StopType, string> = {
  origin: 'Origin',
  destination: 'Destination',
  hotel: 'Hotel / Stay',
  sightseeing: 'Sightseeing',
  washroom: 'Washroom Halt',
  restaurant: 'Restaurant',
  custom: 'Custom Stop',
};

interface StopDraft {
  id: string;
  name: string;
  location: string;
  stopType: StopType;
  travelMode: TravelMode;
  arrivalTime: string;
  departureTime: string;
  notes: string;
}

export function RoutePlannerView({
  trip,
  stops,
  isClosed,
  nowMs,
  activeTimeZone,
  weatherState,
  weatherTheme,
  onSaveStops,
  onUpdateTripDates,
  onUpdateTripDestination,
}: RoutePlannerViewProps) {
  const sortedStops = useMemo(
    () => [...stops].sort((a, b) => a.order - b.order),
    [stops]
  );
  const validation = useMemo(() => validateStopTimeline(sortedStops), [sortedStops]);
  const dateProgress = useMemo(
    () => computeTripDateProgress(trip, sortedStops, nowMs, activeTimeZone),
    [trip, sortedStops, nowMs, activeTimeZone]
  );

  const [subTab, setSubTab] = useState<RouteSubTab>('stops');
  const [selectedMapStopId, setSelectedMapStopId] = useState<string | null>(null);
  const [legMetrics, setLegMetrics] = useState<OsmRouteLegMetric[]>([]);
  const handleLegMetricsChange = useCallback((nextMetrics: OsmRouteLegMetric[]) => {
    setLegMetrics((prev) => {
      if (
        prev.length === nextMetrics.length &&
        prev.every(
          (p, idx) =>
            p.fromStopId === nextMetrics[idx].fromStopId &&
            p.toStopId === nextMetrics[idx].toStopId &&
            p.distanceKm === nextMetrics[idx].distanceKm &&
            p.durationMinutes === nextMetrics[idx].durationMinutes &&
            p.mode === nextMetrics[idx].mode
        )
      ) {
        return prev;
      }
      return nextMetrics;
    });
  }, []);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStopId, setEditingStopId] = useState<string | null>(null);
  const [insertAfterIndex, setInsertAfterIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Trip start/end date & final destination editors synced in real time with trip changes
  const [tripStartInput, setTripStartInput] = useState(trip.startDate);
  const [tripEndInput, setTripEndInput] = useState(trip.endDate);
  const [shiftStopsWithStart, setShiftStopsWithStart] = useState(true);
  const [savingDates, setSavingDates] = useState(false);
  const [datesFeedback, setDatesFeedback] = useState<string | null>(null);

  const [tripDestInput, setTripDestInput] = useState(trip.destination);
  const [tripDestValid, setTripDestValid] = useState(true);
  const [savingDest, setSavingDest] = useState(false);
  const [destFeedback, setDestFeedback] = useState<string | null>(null);
  const [stopLocationValid, setStopLocationValid] = useState(false);
  const [editingInitialLocation, setEditingInitialLocation] = useState('');

  useEffect(() => {
    setTripStartInput(trip.startDate);
    setTripEndInput(trip.endDate);
  }, [trip.id, trip.startDate, trip.endDate]);

  useEffect(() => {
    setTripDestInput(trip.destination);
    setTripDestValid(true);
  }, [trip.id, trip.destination]);

  const [draft, setDraft] = useState<StopDraft>({
    id: '',
    name: '',
    location: '',
    stopType: 'sightseeing',
    travelMode: 'car',
    arrivalTime: `${trip.startDate}T10:00`,
    departureTime: `${trip.startDate}T12:00`,
    notes: '',
  });

  const openAddStop = (presetType: StopType = 'sightseeing', afterIdx: number | null = null) => {
    const refStop =
      afterIdx !== null && sortedStops[afterIdx]
        ? sortedStops[afterIdx]
        : sortedStops[sortedStops.length - 1];

    const baseTime = refStop ? refStop.departureTime : `${trip.startDate}T09:00`;
    const baseMs = Date.parse(baseTime);
    const arrIso = Number.isNaN(baseMs)
      ? `${trip.startDate}T09:00`
      : new Date(baseMs + 60 * 60000).toISOString().slice(0, 16);
    const stayMins = presetType === 'washroom' ? 20 : presetType === 'restaurant' ? 60 : 180;
    const depIso = Number.isNaN(Date.parse(arrIso))
      ? `${trip.startDate}T11:00`
      : new Date(Date.parse(arrIso) + stayMins * 60000).toISOString().slice(0, 16);

    const presetName =
      presetType === 'washroom'
        ? 'Restroom & Refreshment Halt'
        : presetType === 'restaurant'
        ? 'Lunch / Dining Stop'
        : '';

    setEditingStopId(null);
    setEditingInitialLocation('');
    setStopLocationValid(false);
    setInsertAfterIndex(afterIdx);
    setErrorMsg(null);
    setDraft({
      id: makeSafeId('stop'),
      name: presetName,
      location: '',
      stopType: presetType,
      travelMode: refStop?.travelMode ?? 'car',
      arrivalTime: arrIso,
      departureTime: depIso,
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditStop = (stop: TripStop) => {
    setEditingStopId(stop.id);
    setEditingInitialLocation(stop.location);
    setStopLocationValid(Boolean(stop.location.trim()));
    setInsertAfterIndex(null);
    setErrorMsg(null);
    setDraft({
      id: stop.id,
      name: stop.name,
      location: stop.location,
      stopType: stop.stopType,
      travelMode: stop.travelMode,
      arrivalTime: stop.arrivalTime.slice(0, 16),
      departureTime: stop.departureTime.slice(0, 16),
      notes: stop.notes,
    });
    setModalOpen(true);
  };

  const handleSubmitDraft = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim() || !draft.location.trim()) {
      setErrorMsg('Please enter both a stop name and location.');
      return;
    }
    if (!stopLocationValid) {
      setErrorMsg('Please choose a real-world location for this stop from the dropdown list.');
      return;
    }
    if (Date.parse(draft.departureTime) < Date.parse(draft.arrivalTime)) {
      setErrorMsg('Departure time cannot be earlier than arrival time.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const candidateStop: TripStop = {
        id: draft.id,
        tripId: trip.id,
        order: 0,
        name: draft.name.trim(),
        location: draft.location.trim(),
        stopType: draft.stopType,
        travelMode: draft.travelMode,
        arrivalTime: draft.arrivalTime,
        departureTime: draft.departureTime,
        stayDurationMinutes: 0,
        notes: draft.notes.trim(),
      };

      let nextStops: TripStop[];
      if (editingStopId) {
        nextStops = updateStopInRoute(sortedStops, editingStopId, candidateStop);
      } else if (insertAfterIndex !== null) {
        nextStops = insertStopBetween(sortedStops, insertAfterIndex, candidateStop);
      } else {
        nextStops = addStopToRoute(sortedStops, candidateStop);
      }

      await onSaveStops(nextStops);
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save stop.');
    } finally {
      setSaving(false);
    }
  };

  const handleMove = async (fromIdx: number, toIdx: number) => {
    if (isClosed || saving) return;
    setSaving(true);
    setActionError(null);
    try {
      await onSaveStops(reorderStops(sortedStops, fromIdx, toIdx));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to reorder stops.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (stopId: string) => {
    if (isClosed || saving) return;
    setSaving(true);
    setActionError(null);
    try {
      await onSaveStops(deleteStopFromRoute(sortedStops, stopId));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to remove stop.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {actionError && (
        <div
          role="alert"
          className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-2 text-xs text-red-800"
        >
          <span>{actionError}</span>
          <button
            type="button"
            aria-label="Dismiss route error"
            onClick={() => setActionError(null)}
            className="text-red-700 hover:text-red-900 p-1"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ts-card">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-900">Multi-Stop Route Planner</h2>
          <p className="text-xs text-slate-500">
            {sortedStops.length} stops · Travel {formatDurationMinutes(validation.totalTravelMinutes)} · Stay {formatDurationMinutes(validation.totalStayMinutes)} · {trip.origin} → {trip.destination}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isClosed}
            onClick={() => openAddStop('washroom', null)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors min-h-[40px] ts-press"
          >
            <Coffee className="w-3.5 h-3.5" />
            Quick Washroom Stop
          </button>
          <button
            type="button"
            disabled={isClosed}
            onClick={() => openAddStop('restaurant', null)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors min-h-[40px] ts-press"
          >
            <Utensils className="w-3.5 h-3.5" />
            Quick Restaurant Stop
          </button>
          <button
            type="button"
            disabled={isClosed}
            onClick={() => openAddStop('sightseeing', null)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white ts-accent-bg ts-press disabled:opacity-50 rounded-lg min-h-[40px]"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Stop
          </button>
        </div>
      </div>

      {/* Sub-navigation within Route & Stops */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Route planner views"
          className="inline-flex items-center gap-1 p-1 ts-tab-track rounded-xl self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'stops'}
            onClick={() => setSubTab('stops')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ts-press ${
              subTab === 'stops'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Route className="w-3.5 h-3.5 ts-accent-text" />
            Route &amp; Stops ({sortedStops.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'schedule'}
            onClick={() => setSubTab('schedule')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ts-press ${
              subTab === 'schedule'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 ts-accent-text" />
            Dates &amp; Destination
          </button>
        </div>

        {subTab === 'stops' && (
          <button
            type="button"
            onClick={() => setSubTab('schedule')}
            className="text-xs font-semibold ts-accent-text hover:underline self-start sm:self-auto ts-press"
          >
            Change trip dates or final destination →
          </button>
        )}
      </div>

      {subTab === 'schedule' && (
        <div key="route-schedule" className="space-y-6 tab-panel-enter">
          {/* Trip Schedule Window & Final Destination (synced across Overview & all collaborators) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5 ts-card">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (isClosed || savingDates) return;
                if (!tripStartInput || !tripEndInput) {
                  setDatesFeedback('Both start and end dates are required.');
                  return;
                }
                if (tripEndInput < tripStartInput) {
                  setDatesFeedback('End date cannot be earlier than start date.');
                  return;
                }
                setSavingDates(true);
                setDatesFeedback(null);
                try {
                  const nextStops =
                    shiftStopsWithStart && tripStartInput !== trip.startDate
                      ? shiftTripStopsByDates(sortedStops, trip.startDate, tripStartInput)
                      : sortedStops;
                  await onUpdateTripDates(tripStartInput, tripEndInput, nextStops);
                  setDatesFeedback('Trip dates updated across overview & all collaborators.');
                } catch (err) {
                  setDatesFeedback(
                    err instanceof Error ? err.message : 'Unable to update trip dates.'
                  );
                } finally {
                  setSavingDates(false);
                }
              }}
              className="flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 ts-accent-text" />
                  Overall Trip Dates
                </p>
                <p className="text-xs text-slate-500">
                  Editing stop dates or changing this range updates the Overview timeline for everyone in real time.
                </p>
                {datesFeedback && (
                  <p className="text-xs font-medium ts-accent-text">{datesFeedback}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <label htmlFor="route-trip-start" className="text-xs font-medium text-slate-600">
                    Start
                  </label>
                  <input
                    id="route-trip-start"
                    type="date"
                    disabled={isClosed || savingDates}
                    value={tripStartInput}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setTripStartInput(nextStart);
                      setDatesFeedback(null);
                      if (shiftStopsWithStart && nextStart && trip.startDate && trip.endDate) {
                        const prevStartMs = Date.parse(trip.startDate);
                        const prevEndMs = Date.parse(trip.endDate);
                        const nextStartMs = Date.parse(nextStart);
                        if (!Number.isNaN(prevStartMs) && !Number.isNaN(prevEndMs) && !Number.isNaN(nextStartMs)) {
                          const durationMs = Math.max(0, prevEndMs - prevStartMs);
                          setTripEndInput(new Date(nextStartMs + durationMs).toISOString().slice(0, 10));
                        }
                      }
                    }}
                    className="px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-slate-50 disabled:opacity-60 ts-input"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="route-trip-end" className="text-xs font-medium text-slate-600">
                    End
                  </label>
                  <input
                    id="route-trip-end"
                    type="date"
                    disabled={isClosed || savingDates}
                    value={tripEndInput}
                    min={tripStartInput}
                    onChange={(e) => {
                      setTripEndInput(e.target.value);
                      setDatesFeedback(null);
                    }}
                    className="px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-slate-50 disabled:opacity-60 ts-input"
                  />
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 select-none cursor-pointer">
                  <input
                    type="checkbox"
                    checked={shiftStopsWithStart}
                    disabled={isClosed || savingDates}
                    onChange={(e) => setShiftStopsWithStart(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Shift stop dates
                </label>

                <button
                  type="submit"
                  disabled={
                    isClosed ||
                    savingDates ||
                    (tripStartInput === trip.startDate && tripEndInput === trip.endDate)
                  }
                  className="px-3.5 py-1.5 text-xs font-semibold text-white ts-accent-bg ts-press disabled:opacity-45 rounded-lg min-h-[36px]"
                >
                  {savingDates ? 'Updating...' : 'Apply Dates'}
                </button>
              </div>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const clean = tripDestInput.trim();
                if (isClosed || savingDest || !clean) return;
                setSavingDest(true);
                setDestFeedback(null);
                try {
                  await onUpdateTripDestination(clean);
                  setDestFeedback('Final destination updated across route, overview, weather & budgets.');
                } catch (err) {
                  setDestFeedback(
                    err instanceof Error ? err.message : 'Unable to update final destination.'
                  );
                } finally {
                  setSavingDest(false);
                }
              }}
              className="pt-4 border-t border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 ts-accent-text" />
                  Final Destination ({trip.origin} → {trip.destination})
                </p>
                <p className="text-xs text-slate-500">
                  Change the trip&apos;s final destination anytime; updates the final route stop, weather, and benchmark rates.
                </p>
                {destFeedback && (
                  <p className="text-xs font-medium ts-accent-text">{destFeedback}</p>
                )}
              </div>

              <div className="flex flex-wrap items-start gap-2 sm:min-w-[340px]">
                <LocationAutocompleteInput
                  id="route-final-destination"
                  maxLength={120}
                  disabled={isClosed || savingDest}
                  initialVerifiedValue={trip.destination}
                  placeholder="Type a city or place..."
                  value={tripDestInput}
                  onChange={(val) => {
                    setTripDestInput(val);
                    setDestFeedback(null);
                  }}
                  onValidityChange={setTripDestValid}
                  className="w-full min-w-[210px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-50 disabled:opacity-60 ts-input"
                />
                <button
                  type="submit"
                  disabled={
                    isClosed ||
                    savingDest ||
                    !tripDestInput.trim() ||
                    !tripDestValid ||
                    tripDestInput.trim() === trip.destination
                  }
                  className="px-3.5 py-1.5 text-xs font-semibold text-white ts-accent-bg ts-press disabled:opacity-45 rounded-lg min-h-[34px] shrink-0"
                >
                  {savingDest ? 'Saving...' : 'Update Destination'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {subTab === 'stops' && (
        <div key="route-stops" className="space-y-6 tab-panel-enter">
          {/* Interactive Keyless OpenStreetMap Route Map */}
          <OsmRouteMapPanel
            stops={sortedStops}
            weatherTheme={weatherTheme}
            selectedStopId={selectedMapStopId}
            onSelectStop={setSelectedMapStopId}
            onLegMetricsChange={handleLegMetricsChange}
          />

          {/* Plain-Text Route Corridor & Stop Overview */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 ts-card">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Route className="w-4 h-4 ts-accent-text" />
                  Route Corridor Summary
                </h3>
                <p className="text-xs text-slate-500">
                  Ordered stops, addresses, and travel modes from {trip.origin} to {trip.destination}.
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-600">
                {sortedStops.length} {sortedStops.length === 1 ? 'stop' : 'stops'} · Travel{' '}
                {formatDurationMinutes(validation.totalTravelMinutes)} · Stay{' '}
                {formatDurationMinutes(validation.totalStayMinutes)}
              </div>
            </div>

            {sortedStops.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {sortedStops.map((stop, idx) => (
                  <div key={stop.id} className="flex items-center gap-2">
                    <div className="ts-soft-surface border rounded-lg px-3 py-2 text-xs">
                      <p className="font-semibold text-slate-900">
                        <span className="font-mono tabular-nums ts-accent-text mr-1.5">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        {stop.name}
                      </p>
                      <p className="text-[11px] text-slate-600 mt-0.5">{stop.location}</p>
                    </div>
                    {idx < sortedStops.length - 1 && (
                      <div className="flex flex-col items-center text-[10px] text-slate-500 px-0.5">
                        <ArrowRight className="w-3.5 h-3.5 ts-accent-text" />
                        <span>{TRAVEL_MODE_LABELS[sortedStops[idx + 1].travelMode]}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Add stops below to outline the journey corridor.
              </p>
            )}
          </section>

          {/* Sequential Timeline Validation Banner */}
          <div
            className={`border rounded-xl p-4 flex items-start gap-3 ${
              validation.valid
                ? 'bg-white border-slate-200'
                : 'bg-red-50/70 border-red-200'
            }`}
          >
            {validation.valid ? (
              <CheckCircle2 className="w-5 h-5 text-green-700 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 text-xs">
              <p className={`font-semibold ${validation.valid ? 'text-slate-900' : 'text-red-900'}`}>
                {validation.valid
                  ? 'Sequential route timeline verified — no overlapping arrivals or negative durations.'
                  : `${validation.errors.length} timeline conflict(s) detected`}
              </p>
              {validation.errors.map((err, i) => (
                <p key={i} className="text-red-800">
                  {err.stopName}: {err.message}
                </p>
              ))}
              {validation.warnings.map((warn, i) => (
                <p key={i} className="text-amber-800">
                  Note ({warn.stopName}): {warn.message}
                </p>
              ))}
            </div>
          </div>

          {/* Stops List */}
          {sortedStops.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <MapPin className="w-8 h-8 text-slate-400 mx-auto" />
              <h3 className="text-base font-semibold text-slate-900">No stops in this route yet</h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Add your origin, intermediate cities, hotels, washroom halts, or dining stops worldwide.
              </p>
              <button
                type="button"
                disabled={isClosed}
                onClick={() => openAddStop('origin', null)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white ts-accent-bg ts-press rounded-lg"
              >
                <Plus className="w-4 h-4" />
                Add First Stop
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {sortedStops.map((stop, idx) => {
                const incomingLeg = idx > 0 ? validation.legs[idx - 1] : null;
                const incomingOsmMetric =
                  idx > 0
                    ? legMetrics.find(
                        (m) =>
                          m.fromStopId === sortedStops[idx - 1].id && m.toStopId === stop.id
                      )
                    : undefined;
                return (
                  <div key={stop.id} className="space-y-2">
                    {/* Travel Leg Connector & Insert Between Control */}
                    {idx > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-slate-100/80 border border-slate-200 rounded-lg text-xs text-slate-600">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-slate-800">
                            Leg {idx}: {TRAVEL_MODE_LABELS[stop.travelMode]}
                          </span>
                          {incomingOsmMetric && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums text-slate-700">
                                {incomingOsmMetric.distanceKm.toFixed(1)} km
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {incomingLeg && incomingLeg.isValid
                              ? `${formatDurationMinutes(incomingLeg.travelMinutes)} scheduled`
                              : 'Timeline conflict'}
                          </span>
                        </div>
                        {!isClosed && (
                          <button
                            type="button"
                            onClick={() => openAddStop('custom', idx - 1)}
                            className="text-xs font-semibold ts-accent-text hover:underline whitespace-nowrap ts-press"
                          >
                            + Insert stop here
                          </button>
                        )}
                      </div>
                    )}

                    {/* Stop Card */}
                    {(() => {
                      const stopLive = dateProgress.stopStatuses[stop.id];
                      const statusColor =
                        stopLive?.status === 'active'
                          ? 'ts-accent-text font-semibold'
                          : stopLive?.status === 'completed'
                          ? 'text-slate-600'
                          : 'text-sky-700 font-medium';
                      return (
                        <div
                          className={`bg-white border rounded-xl p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 ts-card ${
                            stopLive?.status === 'active'
                              ? 'ts-accent-border ring-1'
                              : 'border-slate-200'
                          }`}
                          style={
                            stopLive?.status === 'active'
                              ? { ['--tw-ring-color' as string]: 'var(--ts-ring)' }
                              : undefined
                          }
                        >
                          <div className="space-y-2 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className="font-mono tabular-nums font-semibold text-slate-700">
                                {String(idx + 1).padStart(2, '0')}.
                              </span>
                              <span className="font-medium ts-accent-text">
                                {STOP_TYPE_LABELS[stop.stopType]}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                <Clock className="w-3 h-3" />
                                Stay {formatDurationMinutes(stop.stayDurationMinutes)}
                              </span>
                              {stopLive && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className={statusColor}>{stopLive.relativeLabel}</span>
                                </>
                              )}
                            </div>

                            <h3 className="text-base font-semibold text-slate-900">{stop.name}</h3>
                            <p className="text-xs text-slate-600 flex flex-wrap items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{stop.location}</span>
                              <span aria-hidden="true">·</span>
                              <button
                                type="button"
                                onClick={() => setSelectedMapStopId(stop.id)}
                                className="font-semibold ts-accent-text hover:underline ts-press"
                              >
                                Focus pin
                              </button>
                            </p>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs text-slate-600 font-mono tabular-nums">
                              <div>Arrive: {stop.arrivalTime.replace('T', ' ')}</div>
                              <div>Depart: {stop.departureTime.replace('T', ' ')}</div>
                            </div>

                            {(() => {
                              const arrDay = (stop.arrivalTime || '').slice(0, 10);
                              const stopForecast = weatherState?.byDate[arrDay]?.forecast;
                              if (!stopForecast) return null;
                              return (
                                <p className="text-xs text-slate-600 flex items-center gap-1.5 pt-0.5">
                                  <CloudSun className="w-3.5 h-3.5 ts-accent-text shrink-0" />
                                  <span>
                                    Day forecast:{' '}
                                    <strong className="font-mono tabular-nums text-slate-900">
                                      {formatTemp(stopForecast.maxTempC, 'C')} / {formatTemp(stopForecast.minTempC, 'C')}
                                    </strong>{' '}
                                    · {stopForecast.conditionText} · {stopForecast.precipChancePercent}% rain
                                  </span>
                                </p>
                              );
                            })()}

                            {stop.notes && (
                              <p className="text-xs text-slate-600 pt-1 leading-relaxed">{stop.notes}</p>
                            )}
                          </div>

                          {!isClosed && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                title="Move stop up"
                                aria-label={`Move ${stop.name} up`}
                                disabled={idx === 0 || saving}
                                onClick={() => handleMove(idx, idx - 1)}
                                className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center ts-press"
                              >
                                <ArrowUp className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Move stop down"
                                aria-label={`Move ${stop.name} down`}
                                disabled={idx === sortedStops.length - 1 || saving}
                                onClick={() => handleMove(idx, idx + 1)}
                                className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center ts-press"
                              >
                                <ArrowDown className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Edit stop"
                                aria-label={`Edit ${stop.name}`}
                                disabled={saving}
                                onClick={() => openEditStop(stop)}
                                className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center ts-press"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Delete stop"
                                aria-label={`Delete ${stop.name}`}
                                disabled={saving}
                                onClick={() => handleDelete(stop.id)}
                                className="p-2 text-red-600 hover:text-red-800 hover:bg-red-50 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center ts-press"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Stop Modal */}
      <AccessibleModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        labelledBy="stop-modal-title"
        maxWidthClass="max-w-lg"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 id="stop-modal-title" className="text-lg font-semibold text-slate-900">
            {editingStopId
              ? 'Edit Route Stop'
              : insertAfterIndex !== null
              ? 'Insert Stop Between Legs'
              : 'Add Route Stop'}
          </h3>
          <button
            type="button"
            aria-label="Close stop modal"
            onClick={() => setModalOpen(false)}
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg ts-press"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {errorMsg && (
          <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmitDraft} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="stop-type-select" className="block text-xs font-medium text-slate-700 mb-1">
                Stop Type
              </label>
              <select
                id="stop-type-select"
                value={draft.stopType}
                onChange={(e) => setDraft({ ...draft, stopType: e.target.value as StopType })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white ts-input"
              >
                {(Object.keys(STOP_TYPE_LABELS) as StopType[]).map((t) => (
                  <option key={t} value={t}>
                    {STOP_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="stop-travel-mode" className="block text-xs font-medium text-slate-700 mb-1">
                Travel Mode to Stop
              </label>
              <select
                id="stop-travel-mode"
                value={draft.travelMode}
                onChange={(e) => setDraft({ ...draft, travelMode: e.target.value as TravelMode })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white ts-input"
              >
                {(Object.keys(TRAVEL_MODE_LABELS) as TravelMode[]).map((m) => (
                  <option key={m} value={m}>
                    {TRAVEL_MODE_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="stop-title-input" className="block text-xs font-medium text-slate-700 mb-1">
              Stop Title
            </label>
            <input
              id="stop-title-input"
              type="text"
              required
              maxLength={120}
              placeholder="e.g., Amber Fort, Highway Washroom, Airport"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input"
            />
          </div>

          <div>
            <label htmlFor="stop-location-input" className="block text-xs font-medium text-slate-700 mb-1">
              Location (Verified Worldwide Place)
            </label>
            <LocationAutocompleteInput
              id="stop-location-input"
              maxLength={160}
              initialVerifiedValue={editingInitialLocation}
              placeholder="Type city, landmark, hotel, or place..."
              value={draft.location}
              onChange={(location) => setDraft((prev) => ({ ...prev, location }))}
              onSelectLocation={(opt) =>
                setDraft((prev) => ({
                  ...prev,
                  location: opt.label.slice(0, 160),
                  name: prev.name.trim() ? prev.name : opt.name.slice(0, 120),
                }))
              }
              onValidityChange={setStopLocationValid}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="stop-arrival-time" className="block text-xs font-medium text-slate-700 mb-1">
                Arrival Date &amp; Time
              </label>
              <input
                id="stop-arrival-time"
                type="datetime-local"
                required
                value={draft.arrivalTime}
                onChange={(e) => setDraft({ ...draft, arrivalTime: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg ts-input"
              />
            </div>
            <div>
              <label htmlFor="stop-departure-time" className="block text-xs font-medium text-slate-700 mb-1">
                Departure Date &amp; Time
              </label>
              <input
                id="stop-departure-time"
                type="datetime-local"
                required
                value={draft.departureTime}
                onChange={(e) => setDraft({ ...draft, departureTime: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg ts-input"
              />
            </div>
          </div>

          <div>
            <label htmlFor="stop-notes-input" className="block text-xs font-medium text-slate-700 mb-1">
              Stay / Stop Notes
            </label>
            <textarea
              id="stop-notes-input"
              rows={3}
              maxLength={500}
              placeholder="Hotel confirmation, check-in details, parking, or meal notes..."
              value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg min-h-[40px] ts-press"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white ts-accent-bg ts-press disabled:opacity-50 rounded-lg min-h-[40px]"
            >
              {saving ? 'Saving...' : editingStopId ? 'Save Changes' : 'Add Stop'}
            </button>
          </div>
        </form>
      </AccessibleModal>
    </div>
  );
}
