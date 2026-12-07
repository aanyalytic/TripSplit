import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useApiIsLoaded,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import { AlertCircle, MapPin, Navigation, RefreshCw } from 'lucide-react';
import { StopType, TripStop } from '../types/trip';
import { formatDurationMinutes } from '../lib/routeEngine';

export interface MapsLegMetric {
  distanceMeters: number;
  durationMillis: number;
}

interface RouteMapPanelProps {
  stops: TripStop[];
  hasApiKey: boolean;
  accentColor?: string;
  onLegMetricsChange?: (legs: MapsLegMetric[]) => void;
}

interface WaypointMarkerData {
  stop: TripStop;
  index: number;
  position: { lat: number; lng: number };
  legDistanceMeters?: number;
  legDurationMillis?: number;
}

type MapTravelMode = 'DRIVING' | 'TWO_WHEELER' | 'WALKING' | 'BICYCLING';

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

const STOP_PIN_COLORS: Record<StopType, { bg: string; border: string; glyph: string }> = {
  origin: { bg: '#047857', border: '#064E3B', glyph: '#FFFFFF' },
  destination: { bg: '#0F172A', border: '#020617', glyph: '#FFFFFF' },
  hotel: { bg: '#0F766E', border: '#115E59', glyph: '#FFFFFF' },
  sightseeing: { bg: '#2563EB', border: '#1E40AF', glyph: '#FFFFFF' },
  washroom: { bg: '#D97706', border: '#92400E', glyph: '#FFFFFF' },
  restaurant: { bg: '#DB2777', border: '#9D174D', glyph: '#FFFFFF' },
  custom: { bg: '#475569', border: '#334155', glyph: '#FFFFFF' },
};

function isQuotaOrRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('Quota')
  );
}

function formatDistanceKm(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 km';
  return `${(meters / 1000).toFixed(1)} km`;
}

export function RouteMapPanel({
  stops,
  hasApiKey,
  accentColor = '#0F766E',
  onLegMetricsChange,
}: RouteMapPanelProps) {
  const [mapTravelMode, setMapTravelMode] = useState<MapTravelMode>('DRIVING');
  const [summary, setSummary] = useState<{
    distanceMeters: number;
    durationMillis: number;
  } | null>(null);
  const [legMetrics, setLegMetrics] = useState<MapsLegMetric[]>([]);
  const [waypointMarkers, setWaypointMarkers] = useState<WaypointMarkerData[]>([]);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  if (!hasApiKey) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-start gap-3 text-xs text-slate-600">
        <MapPin className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold text-slate-900">Google Maps Route Preview Unavailable</p>
          <p className="mt-1">
            Configure <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> to enable interactive multi-stop routing, distance calculations, and place autocomplete.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Map Header Controls */}
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Navigation className="w-4 h-4 ts-accent-text shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Interactive Route Map</h3>
            <p className="text-xs text-slate-500">
              {summary
                ? `Total route: ${formatDistanceKm(summary.distanceMeters)} · Est. ${formatDurationMinutes(Math.round(summary.durationMillis / 60000))} (${mapTravelMode.toLowerCase().replace('_', ' ')})`
                : stops.length < 2
                ? 'Add at least 2 stops to compute a multi-stop route'
                : routeLoading
                ? 'Computing multi-stop route via Google Maps...'
                : 'Ready to display stops'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'DRIVING', label: 'Drive' },
                { id: 'TWO_WHEELER', label: '2-Wheeler' },
                { id: 'WALKING', label: 'Walk' },
                { id: 'BICYCLING', label: 'Cycle' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setMapTravelMode(mode.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mapTravelMode === mode.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {routeError && (
            <button
              type="button"
              onClick={() => setRetryTick((t) => t + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          )}
        </div>
      </div>

      {routeError && (
        <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 flex items-center gap-2 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-700" />
          <span>{routeError}</span>
        </div>
      )}

      {/* Explicit sized map container (CF2) */}
      <div className="relative w-full h-[380px] sm:h-[440px] bg-slate-100">
        <MapLoaderStatus />
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={{ lat: 26.9124, lng: 75.7873 }}
          defaultZoom={6}
          gestureHandling="cooperative"
          mapTypeControl={false}
          streetViewControl={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          <RouteController
            stops={stops}
            travelMode={mapTravelMode}
            accentColor={accentColor}
            retryTick={retryTick}
            onLoadingChange={setRouteLoading}
            onErrorChange={setRouteError}
            onSummaryChange={setSummary}
            onLegMetrics={(legs) => {
              setLegMetrics(legs);
              onLegMetricsChange?.(legs);
            }}
            onMarkersChange={setWaypointMarkers}
          />

          {waypointMarkers.map((item) => {
            const colors = STOP_PIN_COLORS[item.stop.stopType];
            const isSelected = selectedStopId === item.stop.id;
            return (
              <AdvancedMarker
                key={item.stop.id}
                position={item.position}
                title={item.stop.name}
                onClick={() => setSelectedStopId(item.stop.id)}
              >
                <Pin
                  background={colors.bg}
                  borderColor={colors.border}
                  glyphColor={colors.glyph}
                  glyphText={String(item.index + 1)}
                />
                {isSelected && (
                  <InfoWindow
                    position={item.position}
                    onCloseClick={() => setSelectedStopId(null)}
                  >
                    <div className="p-1 max-w-[220px] text-slate-900 space-y-1">
                      <p className="text-xs font-bold">
                        {item.index + 1}. {item.stop.name}
                      </p>
                      <p className="text-[11px] text-slate-600">{item.stop.location}</p>
                      <p className="text-[11px] font-mono text-slate-500">
                        Stay: {formatDurationMinutes(item.stop.stayDurationMinutes)}
                      </p>
                      {item.legDistanceMeters !== undefined && (
                        <p className="text-[11px] font-medium text-teal-800">
                          Leg arrival: {formatDistanceKm(item.legDistanceMeters)} ·{' '}
                          {formatDurationMinutes(
                            Math.round((item.legDurationMillis ?? 0) / 60000)
                          )}
                        </p>
                      )}
                    </div>
                  </InfoWindow>
                )}
              </AdvancedMarker>
            );
          })}
        </GoogleMap>
      </div>

      {/* Leg Metrics Strip */}
      {legMetrics.length > 0 && (
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
          {legMetrics.map((leg, i) => (
            <span key={i} className="font-mono tabular-nums">
              Leg {i + 1}: {formatDistanceKm(leg.distanceMeters)} ({formatDurationMinutes(Math.round(leg.durationMillis / 60000))})
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function MapLoaderStatus() {
  const isLoaded = useApiIsLoaded();
  const status = useApiLoadingStatus();

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="absolute inset-0 z-10 bg-slate-100 flex items-center justify-center p-6 text-center">
        <p className="text-xs text-red-700 max-w-sm">
          Unable to load Google Maps. Check your network connection or API key permissions.
        </p>
      </div>
    );
  }

  if (!isLoaded) {
    return (
      <div className="absolute inset-0 z-10 bg-slate-100 flex items-center justify-center">
        <p className="text-xs text-slate-500">Loading interactive map...</p>
      </div>
    );
  }

  return null;
}

interface RouteControllerProps {
  stops: TripStop[];
  travelMode: MapTravelMode;
  accentColor: string;
  retryTick: number;
  onLoadingChange: (loading: boolean) => void;
  onErrorChange: (err: string | null) => void;
  onSummaryChange: (summary: { distanceMeters: number; durationMillis: number } | null) => void;
  onLegMetrics: (legs: MapsLegMetric[]) => void;
  onMarkersChange: (markers: WaypointMarkerData[]) => void;
}

function RouteController({
  stops,
  travelMode,
  accentColor,
  retryTick,
  onLoadingChange,
  onErrorChange,
  onSummaryChange,
  onLegMetrics,
  onMarkersChange,
}: RouteControllerProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);

  const stopsRef = useRef(stops);
  const onLoadingRef = useRef(onLoadingChange);
  const onErrorRef = useRef(onErrorChange);
  const onSummaryRef = useRef(onSummaryChange);
  const onLegMetricsRef = useRef(onLegMetrics);
  const onMarkersRef = useRef(onMarkersChange);

  useEffect(() => {
    stopsRef.current = stops;
    onLoadingRef.current = onLoadingChange;
    onErrorRef.current = onErrorChange;
    onSummaryRef.current = onSummaryChange;
    onLegMetricsRef.current = onLegMetrics;
    onMarkersRef.current = onMarkersChange;
  });

  // Serialize stop locations into primitive keys for loop-free dependencies
  const sortedLocations = useMemo(() => {
    return [...stops]
      .sort((a, b) => a.order - b.order)
      .map((s) => s.location.trim())
      .filter(Boolean);
  }, [stops]);

  const originKey = sortedLocations[0] ?? '';
  const destinationKey =
    sortedLocations.length >= 2 ? sortedLocations[sortedLocations.length - 1] : '';
  const intermediatesKey =
    sortedLocations.length > 2 ? sortedLocations.slice(1, -1).join('|') : '';

  const applyRouteResult = useCallback(
    (routes: google.maps.routes.Route[] | undefined, mapInstance: google.maps.Map) => {
      if (!routes || routes.length === 0) {
        onSummaryRef.current(null);
        onLegMetricsRef.current([]);
        onMarkersRef.current([]);
        onErrorRef.current('No road route found between these stops.');
        return;
      }

      const primaryRoute = routes[0];
      const newPolylines = primaryRoute.createPolylines();
      newPolylines.forEach((polyline) => {
        polyline.setOptions({
          strokeColor: accentColor,
          strokeOpacity: 0.9,
          strokeWeight: 5,
        });
        polyline.setMap(mapInstance);
      });
      polylinesRef.current = newPolylines;

      if (primaryRoute.viewport) {
        mapInstance.fitBounds(primaryRoute.viewport);
      }

      onSummaryRef.current({
        distanceMeters: primaryRoute.distanceMeters ?? 0,
        durationMillis: primaryRoute.durationMillis ?? 0,
      });

      const currentSorted = [...stopsRef.current].sort((a, b) => a.order - b.order);
      const legs = primaryRoute.legs ?? [];
      onLegMetricsRef.current(
        legs.map((leg) => ({
          distanceMeters: leg.distanceMeters ?? 0,
          durationMillis: leg.durationMillis ?? 0,
        }))
      );

      const markers: WaypointMarkerData[] = [];
      currentSorted.forEach((stop, idx) => {
        if (idx < legs.length && legs[idx]?.startLocation) {
          const loc = legs[idx].startLocation!;
          markers.push({
            stop,
            index: idx,
            position: { lat: loc.lat, lng: loc.lng },
            legDistanceMeters: idx > 0 ? legs[idx - 1]?.distanceMeters : undefined,
            legDurationMillis: idx > 0 ? (legs[idx - 1]?.durationMillis ?? undefined) : undefined,
          });
        } else if (idx === currentSorted.length - 1 && legs.length > 0) {
          const lastLeg = legs[legs.length - 1];
          if (lastLeg?.endLocation) {
            markers.push({
              stop,
              index: idx,
              position: { lat: lastLeg.endLocation.lat, lng: lastLeg.endLocation.lng },
              legDistanceMeters: lastLeg.distanceMeters,
              legDurationMillis: lastLeg.durationMillis ?? undefined,
            });
          }
        }
      });
      onMarkersRef.current(markers);
    },
    [accentColor]
  );

  useEffect(() => {
    if (!originKey || !destinationKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      onSummaryRef.current(null);
      onLegMetricsRef.current([]);
      onMarkersRef.current([]);
      onErrorRef.current(null);
      onLoadingRef.current(false);
      return;
    }

    if (!routesLib || !map) {
      return;
    }

    const requestKey = `${originKey}->${intermediatesKey}->${destinationKey}:${travelMode}:${retryTick}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const sorted = [...stopsRef.current]
        .sort((a, b) => a.order - b.order)
        .filter((s) => s.location.trim() !== '');
      const intermediateAddresses = sorted.slice(1, -1).map((s) => s.location.trim());

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: sorted[0].location.trim(),
        destination: sorted[sorted.length - 1].location.trim(),
        ...(intermediateAddresses.length > 0
          ? { intermediates: intermediateAddresses.map((location) => ({ location })) }
          : {}),
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    onErrorRef.current(null);
    onLoadingRef.current(true);

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        onLoadingRef.current(false);
        applyRouteResult(routes, map);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        // Keep latched so failed requests never auto-retry
        lastFetchedKeyRef.current = requestKey;
        onLoadingRef.current(false);
        onSummaryRef.current(null);
        onLegMetricsRef.current([]);
        onMarkersRef.current([]);
        if (isQuotaOrRateLimitError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Error computing routes:', err);
        onErrorRef.current(
          err instanceof Error
            ? `Unable to compute route: ${err.message}`
            : 'Unable to compute route for these locations.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, intermediatesKey, destinationKey, travelMode, retryTick, applyRouteResult]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}
