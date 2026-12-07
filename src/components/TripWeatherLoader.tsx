import { useEffect, useMemo, useRef } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { buildTripDayWeatherPlans, TripDayWeatherPlan } from '../lib/weatherSchedule';
import {
  DailyForecastRecord,
  fetchForecastForCoordinates,
  WeatherQuotaExceededError,
} from '../services/weatherService';
import { Trip, TripStop } from '../types/trip';

export interface TripDayWeatherEntry extends TripDayWeatherPlan {
  forecast: DailyForecastRecord | null;
  resolvedLocationLabel: string;
}

export interface TripWeatherState {
  tripId: string;
  loading: boolean;
  error: string | null;
  days: TripDayWeatherEntry[];
  byDate: Record<string, TripDayWeatherEntry>;
}

interface CoordEntry {
  lat: number;
  lng: number;
  resolvedLabel: string;
}

const sessionCoordCache = new Map<string, CoordEntry>();
const failedCoordQueries = new Set<string>();

function isQuotaError(err: unknown): boolean {
  if (err instanceof WeatherQuotaExceededError) return true;
  const msg = (err instanceof Error ? err.message : String(err)).toUpperCase();
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QUOTA')
  );
}

interface TripWeatherLoaderProps {
  trip: Trip;
  stops: TripStop[];
  apiKey: string;
  retryTick: number;
  onStateChange: (state: TripWeatherState) => void;
}

export function TripWeatherLoader({
  trip,
  stops,
  apiKey,
  retryTick,
  onStateChange,
}: TripWeatherLoaderProps) {
  const placesLib = useMapsLibrary('places');
  const onStateChangeRef = useRef(onStateChange);
  useEffect(() => {
    onStateChangeRef.current = onStateChange;
  });

  const dayPlans = useMemo(() => buildTripDayWeatherPlans(trip, stops), [trip, stops]);
  const scheduleKey = useMemo(
    () =>
      `${trip.id}|${dayPlans.map((p) => `${p.dateKey}:${p.locationQuery}`).join('|')}|${retryTick}`,
    [trip.id, dayPlans, retryTick]
  );

  const lastCompletedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!placesLib || dayPlans.length === 0) {
      onStateChangeRef.current({
        tripId: trip.id,
        loading: false,
        error: null,
        days: dayPlans.map((p) => ({
          ...p,
          forecast: null,
          resolvedLocationLabel: p.shortLocation,
        })),
        byDate: {},
      });
      return;
    }

    if (lastCompletedKeyRef.current === scheduleKey && retryTick === 0) {
      return;
    }

    let cancelled = false;

    if (retryTick > 0) {
      failedCoordQueries.clear();
    }

    onStateChangeRef.current({
      tripId: trip.id,
      loading: true,
      error: null,
      days: dayPlans.map((p) => ({
        ...p,
        forecast: null,
        resolvedLocationLabel: p.shortLocation,
      })),
      byDate: {},
    });

    const loadAllDays = async () => {
      try {
        // Group needed dateKeys by unique location query so multi-day stops only fetch once
        const datesByLocation = new Map<string, string[]>();
        for (const plan of dayPlans) {
          const key = plan.locationQuery.trim();
          const list = datesByLocation.get(key) ?? [];
          list.push(plan.dateKey);
          datesByLocation.set(key, list);
        }

        const uniqueLocations = Array.from(datesByLocation.keys());
        const resolvedCoords = new Map<string, CoordEntry>();

        for (const locQuery of uniqueLocations) {
          if (cancelled) return;
          const normKey = locQuery.toLowerCase();
          const cached = sessionCoordCache.get(normKey);
          if (cached) {
            resolvedCoords.set(locQuery, cached);
            continue;
          }
          if (failedCoordQueries.has(normKey)) {
            continue;
          }

          try {
            const { places } = await placesLib.Place.searchByText({
              textQuery: locQuery,
              fields: ['displayName', 'formattedAddress', 'location'],
              maxResultCount: 1,
            });
            if (cancelled) return;
            const first = places?.[0];
            if (first?.location) {
              const entry: CoordEntry = {
                lat: first.location.lat(),
                lng: first.location.lng(),
                resolvedLabel: first.displayName || locQuery,
              };
              sessionCoordCache.set(normKey, entry);
              resolvedCoords.set(locQuery, entry);
            } else {
              failedCoordQueries.add(normKey);
            }
          } catch (placeErr) {
            if (isQuotaError(placeErr)) {
              throw placeErr;
            }
            failedCoordQueries.add(normKey);
          }
        }

        const forecastsByLocation = new Map<string, Record<string, DailyForecastRecord>>();

        await Promise.all(
          uniqueLocations.map(async (locQuery) => {
            const coords = resolvedCoords.get(locQuery);
            if (!coords) return;
            const neededDateKeys = datesByLocation.get(locQuery) ?? [];
            const res = await fetchForecastForCoordinates({
              apiKey,
              latitude: coords.lat,
              longitude: coords.lng,
              neededDateKeys,
            });
            forecastsByLocation.set(locQuery, res.daysByDate);
          })
        );

        if (cancelled) return;

        const days: TripDayWeatherEntry[] = dayPlans.map((plan) => {
          const coord = resolvedCoords.get(plan.locationQuery.trim());
          const locForecasts = forecastsByLocation.get(plan.locationQuery.trim());
          const forecast = locForecasts?.[plan.dateKey] ?? null;
          return {
            ...plan,
            forecast,
            resolvedLocationLabel: coord?.resolvedLabel || plan.shortLocation,
          };
        });

        const byDate: Record<string, TripDayWeatherEntry> = {};
        for (const d of days) {
          byDate[d.dateKey] = d;
        }

        lastCompletedKeyRef.current = scheduleKey;
        onStateChangeRef.current({
          tripId: trip.id,
          loading: false,
          error: null,
          days,
          byDate,
        });
      } catch (err) {
        if (cancelled) return;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        lastCompletedKeyRef.current = scheduleKey;
        onStateChangeRef.current({
          tripId: trip.id,
          loading: false,
          error:
            err instanceof Error
              ? err.message
              : 'Unable to load weather forecast for this itinerary.',
          days: dayPlans.map((p) => ({
            ...p,
            forecast: null,
            resolvedLocationLabel: p.shortLocation,
          })),
          byDate: {},
        });
      }
    };

    void loadAllDays();

    return () => {
      cancelled = true;
    };
  }, [placesLib, scheduleKey, apiKey, trip.id, dayPlans, retryTick]);

  return null;
}
