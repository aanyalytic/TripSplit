import { useEffect, useMemo, useRef } from 'react';
import { buildTripDayWeatherPlans, TripDayWeatherPlan } from '../lib/weatherSchedule';
import {
  DailyForecastRecord,
  fetchForecastForCoordinates,
  geocodeLocationOpenMeteo,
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

interface TripWeatherLoaderProps {
  trip: Trip;
  stops: TripStop[];
  retryTick: number;
  onStateChange: (state: TripWeatherState) => void;
}

export function TripWeatherLoader({
  trip,
  stops,
  retryTick,
  onStateChange,
}: TripWeatherLoaderProps) {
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
    if (dayPlans.length === 0) {
      onStateChangeRef.current({
        tripId: trip.id,
        loading: false,
        error: null,
        days: [],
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
        const uniqueLocations = Array.from(
          new Set(dayPlans.map((p) => p.locationQuery.trim()).filter(Boolean))
        );
        const resolvedCoords = new Map<string, CoordEntry>();

        await Promise.all(
          uniqueLocations.map(async (locQuery) => {
            const normKey = locQuery.toLowerCase();
            const cached = sessionCoordCache.get(normKey);
            if (cached) {
              resolvedCoords.set(locQuery, cached);
              return;
            }
            if (failedCoordQueries.has(normKey)) {
              return;
            }

            try {
              const geocoded = await geocodeLocationOpenMeteo(locQuery);
              if (cancelled) return;
              if (geocoded) {
                const entry: CoordEntry = {
                  lat: geocoded.latitude,
                  lng: geocoded.longitude,
                  resolvedLabel: geocoded.resolvedLabel,
                };
                sessionCoordCache.set(normKey, entry);
                resolvedCoords.set(locQuery, entry);
              } else {
                failedCoordQueries.add(normKey);
              }
            } catch {
              failedCoordQueries.add(normKey);
            }
          })
        );

        if (cancelled) return;

        const forecastsByLocation = new Map<string, Record<string, DailyForecastRecord>>();

        await Promise.all(
          uniqueLocations.map(async (locQuery) => {
            const coords = resolvedCoords.get(locQuery);
            if (!coords) return;
            const res = await fetchForecastForCoordinates({
              latitude: coords.lat,
              longitude: coords.lng,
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
  }, [scheduleKey, trip.id, dayPlans, retryTick]);

  return null;
}
