import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Loader2, Map as MapIcon, Maximize2, Navigation } from 'lucide-react';
import { StopType, TravelMode, TripStop } from '../types/trip';
import { formatDurationMinutes, TRAVEL_MODE_LABELS } from '../lib/routeEngine';
import { WeatherTheme } from '../lib/weatherTheme';
import { searchWorldLocations } from '../services/locationService';
import { geocodeLocationOpenMeteo } from '../services/weatherService';

export interface OsmRouteLegMetric {
  fromStopId: string;
  toStopId: string;
  distanceKm: number;
  durationMinutes: number;
  mode: TravelMode;
  isRoadRoute: boolean;
}

interface ResolvedPoint {
  stop: TripStop;
  index: number;
  lat: number;
  lng: number;
  resolvedLabel: string;
}

interface ResolvedLegGeometry {
  metric: OsmRouteLegMetric;
  coords: [number, number][]; // [lat, lng] pairs for Leaflet
}

interface OsmRouteMapPanelProps {
  stops: TripStop[];
  weatherTheme: WeatherTheme;
  selectedStopId?: string | null;
  onSelectStop?: (stopId: string) => void;
  onLegMetricsChange?: (legs: OsmRouteLegMetric[]) => void;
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

const geocodePointCache = new Map<
  string,
  { lat: number; lng: number; resolvedLabel: string } | null
>();

const legRouteCache = new Map<
  string,
  { coords: [number, number][]; distanceKm: number; durationMinutes: number; isRoadRoute: boolean }
>();

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function estimateFallbackMinutes(distanceKm: number, mode: TravelMode): number {
  const speedsKmh: Record<TravelMode, number> = {
    car: 58,
    cab: 54,
    bus: 46,
    train: 85,
    flight: 720,
    bike: 38,
    walking: 4.8,
  };
  const speed = speedsKmh[mode] ?? 50;
  const overhead = mode === 'flight' ? 45 : 0;
  return Math.max(1, Math.round((distanceKm / speed) * 60 + overhead));
}

async function resolveStopCoordinates(
  locationQuery: string,
  signal: AbortSignal
): Promise<{ lat: number; lng: number; resolvedLabel: string } | null> {
  const clean = locationQuery.trim();
  if (!clean) return null;

  const key = clean.toLowerCase();
  if (geocodePointCache.has(key)) {
    return geocodePointCache.get(key) ?? null;
  }

  try {
    const matches = await searchWorldLocations(clean, signal);
    if (matches.length > 0) {
      const top = matches[0];
      const found = {
        lat: top.latitude,
        lng: top.longitude,
        resolvedLabel: top.label,
      };
      geocodePointCache.set(key, found);
      return found;
    }
  } catch (err) {
    if (signal.aborted) throw err;
  }

  if (signal.aborted) return null;

  try {
    const om = await geocodeLocationOpenMeteo(clean);
    if (om) {
      const found = {
        lat: om.latitude,
        lng: om.longitude,
        resolvedLabel: om.resolvedLabel,
      };
      geocodePointCache.set(key, found);
      return found;
    }
  } catch {
    // Ignore fallback failure
  }

  geocodePointCache.set(key, null);
  return null;
}

async function resolveLegGeometry(
  from: ResolvedPoint,
  to: ResolvedPoint,
  mode: TravelMode,
  signal: AbortSignal
): Promise<ResolvedLegGeometry> {
  const directKm = haversineKm(from.lat, from.lng, to.lat, to.lng);
  const directCoords: [number, number][] = [
    [from.lat, from.lng],
    [to.lat, to.lng],
  ];

  const supportsRoadRouting =
    (mode === 'car' || mode === 'cab' || mode === 'bus' || mode === 'bike' || mode === 'walking') &&
    directKm > 0.05 &&
    directKm <= 4500;

  if (!supportsRoadRouting) {
    return {
      metric: {
        fromStopId: from.stop.id,
        toStopId: to.stop.id,
        distanceKm: directKm,
        durationMinutes: estimateFallbackMinutes(directKm, mode),
        mode,
        isRoadRoute: false,
      },
      coords: directCoords,
    };
  }

  const cacheKey = `${from.lat.toFixed(4)},${from.lng.toFixed(4)}->${to.lat.toFixed(4)},${to.lng.toFixed(4)}:${mode}`;
  const cached = legRouteCache.get(cacheKey);
  if (cached) {
    return {
      metric: {
        fromStopId: from.stop.id,
        toStopId: to.stop.id,
        distanceKm: cached.distanceKm,
        durationMinutes: cached.durationMinutes,
        mode,
        isRoadRoute: cached.isRoadRoute,
      },
      coords: cached.coords,
    };
  }

  try {
    const timeoutController = new AbortController();
    const timer = window.setTimeout(() => timeoutController.abort(), 4500);
    const onParentAbort = () => timeoutController.abort();
    signal.addEventListener('abort', onParentAbort, { once: true });

    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${from.lng.toFixed(5)},${from.lat.toFixed(5)};${to.lng.toFixed(5)},${to.lat.toFixed(5)}?overview=full&geometries=geojson`;
      const res = await fetch(url, { signal: timeoutController.signal });
      if (res.ok) {
        const json = (await res.json()) as {
          code?: string;
          routes?: Array<{
            distance?: number;
            duration?: number;
            geometry?: { coordinates?: [number, number][] };
          }>;
        };
        const route = json.routes?.[0];
        const rawCoords = route?.geometry?.coordinates;
        if (json.code === 'Ok' && route && Array.isArray(rawCoords) && rawCoords.length >= 2) {
          const latLngs: [number, number][] = rawCoords.map(([lng, lat]) => [lat, lng]);
          const distKm = typeof route.distance === 'number' ? route.distance / 1000 : directKm;
          let durMins =
            typeof route.duration === 'number'
              ? Math.max(1, Math.round(route.duration / 60))
              : estimateFallbackMinutes(distKm, mode);

          if (mode === 'bus') durMins = Math.round(durMins * 1.2);
          else if (mode === 'bike') durMins = Math.round(durMins * 1.15);
          else if (mode === 'walking') durMins = estimateFallbackMinutes(distKm, 'walking');

          const cachedEntry = {
            coords: latLngs,
            distanceKm: distKm,
            durationMinutes: durMins,
            isRoadRoute: true,
          };
          legRouteCache.set(cacheKey, cachedEntry);

          return {
            metric: {
              fromStopId: from.stop.id,
              toStopId: to.stop.id,
              distanceKm: distKm,
              durationMinutes: durMins,
              mode,
              isRoadRoute: true,
            },
            coords: latLngs,
          };
        }
      }
    } finally {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', onParentAbort);
    }
  } catch {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  }

  return {
    metric: {
      fromStopId: from.stop.id,
      toStopId: to.stop.id,
      distanceKm: directKm,
      durationMinutes: estimateFallbackMinutes(directKm, mode),
      mode,
      isRoadRoute: false,
    },
    coords: directCoords,
  };
}

function buildStopPopupElement(point: ResolvedPoint): HTMLElement {
  const container = document.createElement('div');
  container.className = 'text-xs leading-snug min-w-[185px] max-w-[240px] space-y-1';

  const kicker = document.createElement('div');
  kicker.className = 'text-[11px] font-semibold text-slate-500';
  kicker.textContent = `${String(point.index + 1).padStart(2, '0')} · ${
    STOP_TYPE_LABELS[point.stop.stopType]
  }`;
  container.appendChild(kicker);

  const title = document.createElement('div');
  title.className = 'text-sm font-semibold text-slate-900';
  title.textContent = point.stop.name;
  container.appendChild(title);

  const loc = document.createElement('div');
  loc.className = 'text-slate-600';
  loc.textContent = point.stop.location;
  container.appendChild(loc);

  const times = document.createElement('div');
  times.className = 'text-[11px] font-mono text-slate-500 pt-1 border-t border-slate-100';
  times.textContent = `${(point.stop.arrivalTime || '').replace('T', ' ')} → ${(
    point.stop.departureTime || ''
  ).replace('T', ' ')}`;
  container.appendChild(times);

  return container;
}

function createStopDivIcon(
  orderLabel: string,
  accentHex: string,
  isSelected: boolean
): L.DivIcon {
  const bg = isSelected ? accentHex : '#ffffff';
  const fg = isSelected ? '#ffffff' : '#0f172a';
  const ring = isSelected ? '0 0 0 4px rgba(15, 23, 42, 0.14)' : '0 2px 6px rgba(15, 23, 42, 0.22)';
  return L.divIcon({
    className: '',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:${bg};color:${fg};border:2.5px solid ${accentHex};box-shadow:${ring};display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;font-variant-numeric:tabular-nums;line-height:1;">${orderLabel}</div>`,
  });
}

export function OsmRouteMapPanel({
  stops,
  weatherTheme,
  selectedStopId,
  onSelectStop,
  onLegMetricsChange,
}: OsmRouteMapPanelProps) {
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const markerMapRef = useRef<Map<string, L.Marker>>(new Map());
  const boundsRef = useRef<L.LatLngBounds | null>(null);

  const onSelectStopRef = useRef(onSelectStop);
  onSelectStopRef.current = onSelectStop;
  const onLegMetricsChangeRef = useRef(onLegMetricsChange);
  onLegMetricsChangeRef.current = onLegMetricsChange;
  const lastEmittedMetricsKeyRef = useRef<string>('');

  const [loading, setLoading] = useState(false);
  const [resolvedPoints, setResolvedPoints] = useState<ResolvedPoint[]>([]);
  const [legGeometries, setLegGeometries] = useState<ResolvedLegGeometry[]>([]);
  const [unresolvedStops, setUnresolvedStops] = useState<string[]>([]);

  const sortedStops = useMemo(
    () => [...stops].sort((a, b) => a.order - b.order),
    [stops]
  );

  const stopsSignature = useMemo(
    () =>
      sortedStops
        .map(
          (s) =>
            `${s.id}:${s.order}:${s.name.trim()}:${s.location.trim()}:${s.stopType}:${s.travelMode}`
        )
        .join('|'),
    [sortedStops]
  );

  const sortedStopsRef = useRef(sortedStops);
  sortedStopsRef.current = sortedStops;

  const hasStops = sortedStops.length > 0;

  // Initialize Leaflet map instance once when stops > 0 and host mounts
  useEffect(() => {
    if (!hasStops || !mapHostRef.current || mapRef.current) return;

    const map = L.map(mapHostRef.current, {
      center: [26.9124, 75.7873],
      zoom: 5,
      scrollWheelZoom: false,
      attributionControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      markerMapRef.current.clear();
      boundsRef.current = null;
    };
  }, [hasStops]);

  // Resolve stop coordinates & OSRM road route legs only when stops signature changes
  useEffect(() => {
    const activeStops = sortedStopsRef.current;
    if (activeStops.length === 0) {
      setResolvedPoints([]);
      setLegGeometries([]);
      setUnresolvedStops([]);
      if (lastEmittedMetricsKeyRef.current !== '') {
        lastEmittedMetricsKeyRef.current = '';
        onLegMetricsChangeRef.current?.([]);
      }
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    (async () => {
      try {
        const geocoded = await Promise.all(
          activeStops.map(async (stop, index) => {
            const point = await resolveStopCoordinates(stop.location, controller.signal);
            return { stop, index, point };
          })
        );

        if (controller.signal.aborted) return;

        const points: ResolvedPoint[] = [];
        const missing: string[] = [];

        for (const item of geocoded) {
          if (item.point) {
            points.push({
              stop: item.stop,
              index: item.index,
              lat: item.point.lat,
              lng: item.point.lng,
              resolvedLabel: item.point.resolvedLabel,
            });
          } else {
            missing.push(item.stop.name);
          }
        }

        setResolvedPoints(points);
        setUnresolvedStops(missing);

        const legPromises: Promise<ResolvedLegGeometry>[] = [];
        for (let i = 1; i < points.length; i += 1) {
          const prev = points[i - 1];
          const curr = points[i];
          legPromises.push(resolveLegGeometry(prev, curr, curr.stop.travelMode, controller.signal));
        }

        const resolvedLegs = await Promise.all(legPromises);
        if (controller.signal.aborted) return;

        setLegGeometries(resolvedLegs);
        const nextMetrics = resolvedLegs.map((l) => l.metric);
        const metricsKey = nextMetrics
          .map(
            (m) =>
              `${m.fromStopId}->${m.toStopId}:${m.distanceKm.toFixed(2)}:${m.durationMinutes}:${m.mode}`
          )
          .join('|');
        if (lastEmittedMetricsKeyRef.current !== metricsKey) {
          lastEmittedMetricsKeyRef.current = metricsKey;
          onLegMetricsChangeRef.current?.(nextMetrics);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error('OpenStreetMap route resolution error:', err);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, [stopsSignature]);

  // Draw markers and polylines on Leaflet layer group
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    markerMapRef.current.clear();

    if (resolvedPoints.length === 0) {
      boundsRef.current = null;
      return;
    }

    const bounds = L.latLngBounds([]);

    // Draw polylines first so markers sit above routes
    for (const leg of legGeometries) {
      const polyline = L.polyline(leg.coords, {
        color: weatherTheme.accentHex,
        weight: leg.metric.isRoadRoute ? 4 : 2.5,
        opacity: leg.metric.isRoadRoute ? 0.85 : 0.65,
        dashArray: leg.metric.isRoadRoute ? undefined : '6 7',
      });

      const legTooltip = `${TRAVEL_MODE_LABELS[leg.metric.mode]} · ${leg.metric.distanceKm.toFixed(
        1
      )} km · ~${formatDurationMinutes(leg.metric.durationMinutes)}`;
      polyline.bindTooltip(legTooltip, { sticky: true });
      polyline.addTo(group);

      for (const [lat, lng] of leg.coords) {
        bounds.extend([lat, lng]);
      }
    }

    // Draw numbered stop markers
    for (const point of resolvedPoints) {
      const label = String(point.index + 1).padStart(2, '0');
      const isSelected = selectedStopId === point.stop.id;
      const marker = L.marker([point.lat, point.lng], {
        icon: createStopDivIcon(label, weatherTheme.accentHex, isSelected),
        zIndexOffset: isSelected ? 500 : point.index,
      });

      marker.bindPopup(buildStopPopupElement(point), {
        maxWidth: 260,
        closeButton: true,
      });

      marker.on('click', () => {
        onSelectStopRef.current?.(point.stop.id);
      });

      marker.addTo(group);
      markerMapRef.current.set(point.stop.id, marker);
      bounds.extend([point.lat, point.lng]);
    }

    boundsRef.current = bounds;

    if (bounds.isValid()) {
      if (resolvedPoints.length === 1) {
        map.setView([resolvedPoints[0].lat, resolvedPoints[0].lng], 12, { animate: false });
      } else {
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14, animate: false });
      }
    }
  }, [resolvedPoints, legGeometries, weatherTheme.accentHex]);

  // Highlight active pin, pan & open popup without resetting overall fitBounds
  useEffect(() => {
    for (const point of resolvedPoints) {
      const marker = markerMapRef.current.get(point.stop.id);
      if (!marker) continue;
      const label = String(point.index + 1).padStart(2, '0');
      const isSelected = selectedStopId === point.stop.id;
      marker.setIcon(createStopDivIcon(label, weatherTheme.accentHex, isSelected));
      marker.setZIndexOffset(isSelected ? 500 : point.index);
    }

    if (!selectedStopId || !mapRef.current) return;
    const marker = markerMapRef.current.get(selectedStopId);
    if (!marker) return;
    const latLng = marker.getLatLng();
    mapRef.current.panTo(latLng, { animate: true });
    marker.openPopup();
  }, [selectedStopId, resolvedPoints, weatherTheme.accentHex]);

  const handleFitBounds = () => {
    const map = mapRef.current;
    const bounds = boundsRef.current;
    if (!map || !bounds || !bounds.isValid()) return;
    if (resolvedPoints.length === 1) {
      map.setView([resolvedPoints[0].lat, resolvedPoints[0].lng], 12, { animate: true });
    } else {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14, animate: true });
    }
  };

  const totalDistanceKm = useMemo(
    () => legGeometries.reduce((sum, leg) => sum + leg.metric.distanceKm, 0),
    [legGeometries]
  );

  if (sortedStops.length === 0) {
    return null;
  }

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden ts-card">
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2">
            <MapIcon className="w-4 h-4 ts-accent-text shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900">
              Interactive Route Map
            </h3>
            {loading && (
              <Loader2
                className="w-3.5 h-3.5 ts-accent-text animate-spin shrink-0"
                aria-label="Updating map route"
              />
            )}
          </div>
          <p className="text-xs text-slate-500">
            OpenStreetMap · {resolvedPoints.length} of {sortedStops.length} stops pinned
            {totalDistanceKm > 0 && (
              <>
                {' '}
                ·{' '}
                <span className="font-mono tabular-nums font-medium text-slate-700">
                  {totalDistanceKm.toFixed(1)} km
                </span>{' '}
                total corridor
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={resolvedPoints.length === 0}
            onClick={handleFitBounds}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-45 rounded-lg min-h-[36px] whitespace-nowrap shrink-0 ts-press"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Fit Route
          </button>
        </div>
      </div>

      <div className="relative">
        <div
          ref={mapHostRef}
          className="w-full h-[320px] sm:h-[380px] z-0 bg-slate-100"
          aria-label="OpenStreetMap interactive route map"
        />

        {!loading && resolvedPoints.length === 0 && (
          <div className="absolute inset-0 z-10 bg-white/90 flex flex-col items-center justify-center p-6 text-center space-y-2">
            <Navigation className="w-7 h-7 text-slate-400" />
            <p className="text-sm font-semibold text-slate-900">
              No map coordinates resolved yet
            </p>
            <p className="text-xs text-slate-500 max-w-sm">
              Edit a stop and pick a verified location from the worldwide dropdown to pin it on the OpenStreetMap corridor.
            </p>
          </div>
        )}
      </div>

      <div className="px-5 py-2.5 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-5 h-0.5 inline-block rounded-full"
              style={{ backgroundColor: weatherTheme.accentHex }}
            />
            Road route (OSRM)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-5 h-0 inline-block border-t-2 border-dashed"
              style={{ borderColor: weatherTheme.accentHex }}
            />
            Flight / Rail / Direct leg
          </span>
        </div>

        {unresolvedStops.length > 0 ? (
          <span className="text-amber-700 font-medium truncate max-w-full sm:max-w-xs">
            Not pinned: {unresolvedStops.join(', ')}
          </span>
        ) : (
          <span>Click any numbered pin or line segment for details</span>
        )}
      </div>
    </section>
  );
}
