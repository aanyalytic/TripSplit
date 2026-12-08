export interface WorldLocationOption {
  id: string;
  name: string;
  subtitle: string;
  label: string;
  placeType: string;
  latitude: number;
  longitude: number;
  country: string;
}

interface PhotonFeature {
  geometry?: {
    coordinates?: [number, number];
  };
  properties?: {
    osm_id?: number;
    osm_type?: string;
    name?: string;
    city?: string;
    town?: string;
    village?: string;
    state?: string;
    country?: string;
    osm_value?: string;
    osm_key?: string;
  };
}

interface OpenMeteoPlace {
  id?: number;
  name?: string;
  latitude?: number;
  longitude?: number;
  admin1?: string;
  country?: string;
  feature_code?: string;
}

const searchCache = new Map<string, WorldLocationOption[]>();

const PLACE_TYPE_LABELS: Record<string, string> = {
  city: 'City',
  town: 'Town',
  village: 'Village',
  hamlet: 'Settlement',
  suburb: 'District',
  state: 'Region',
  country: 'Country',
  administrative: 'Region',
  hotel: 'Hotel',
  guest_house: 'Stay',
  hostel: 'Hostel',
  resort: 'Resort',
  attraction: 'Landmark',
  castle: 'Heritage',
  monument: 'Monument',
  museum: 'Museum',
  viewpoint: 'Viewpoint',
  restaurant: 'Dining',
  cafe: 'Cafe',
  aerodrome: 'Airport',
  airport: 'Airport',
  station: 'Station',
  peak: 'Peak',
  beach: 'Beach',
  park: 'Park',
};

function formatPlaceType(raw?: string): string {
  if (!raw) return 'Place';
  const key = raw.toLowerCase();
  if (PLACE_TYPE_LABELS[key]) return PLACE_TYPE_LABELS[key];
  return raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function dedupeParts(parts: Array<string | undefined>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const clean = (part || '').trim();
    if (!clean) continue;
    const norm = clean.toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    out.push(clean);
  }
  return out;
}

async function queryPhotonLocations(
  query: string,
  signal?: AbortSignal
): Promise<WorldLocationOption[]> {
  const url = new URL('https://photon.komoot.io/api/');
  url.searchParams.set('q', query);
  url.searchParams.set('limit', '8');
  url.searchParams.set('lang', 'en');

  const res = await fetch(url.toString(), { signal });
  if (!res.ok) {
    throw new Error(`Location lookup returned ${res.status}`);
  }

  const json = (await res.json()) as { features?: PhotonFeature[] };
  const features = Array.isArray(json.features) ? json.features : [];

  const options: WorldLocationOption[] = [];
  const seenLabels = new Set<string>();

  for (let i = 0; i < features.length; i += 1) {
    const f = features[i];
    const p = f.properties;
    const coords = f.geometry?.coordinates;
    if (!p || !coords || coords.length < 2) continue;

    const [lon, lat] = coords;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const locality = p.city || p.town || p.village;
    const primaryName = (p.name || locality || p.state || p.country || '').trim();
    if (!primaryName) continue;

    const fullParts = dedupeParts([primaryName, locality, p.state, p.country]);
    const subtitleParts = dedupeParts([
      locality && locality.toLowerCase() !== primaryName.toLowerCase() ? locality : undefined,
      p.state && p.state.toLowerCase() !== primaryName.toLowerCase() ? p.state : undefined,
      p.country && p.country.toLowerCase() !== primaryName.toLowerCase() ? p.country : undefined,
    ]);

    const label = fullParts.join(', ').slice(0, 140);
    const normLabel = label.toLowerCase();
    if (!label || seenLabels.has(normLabel)) continue;
    seenLabels.add(normLabel);

    options.push({
      id: `${p.osm_type || 'p'}_${p.osm_id || i}_${normLabel}`,
      name: primaryName,
      subtitle: subtitleParts.join(', ') || p.country || 'Worldwide',
      label,
      placeType: formatPlaceType(p.osm_value || p.osm_key),
      latitude: lat,
      longitude: lon,
      country: p.country || '',
    });
  }

  return options;
}

async function queryOpenMeteoLocations(
  query: string,
  signal?: AbortSignal
): Promise<WorldLocationOption[]> {
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.searchParams.set('name', query);
  url.searchParams.set('count', '8');
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');

  const res = await fetch(url.toString(), { signal });
  if (!res.ok) {
    throw new Error(`Geocoding lookup returned ${res.status}`);
  }

  const json = (await res.json()) as { results?: OpenMeteoPlace[] };
  const results = Array.isArray(json.results) ? json.results : [];

  const options: WorldLocationOption[] = [];
  const seenLabels = new Set<string>();

  for (let i = 0; i < results.length; i += 1) {
    const r = results[i];
    if (
      !r.name ||
      typeof r.latitude !== 'number' ||
      typeof r.longitude !== 'number'
    ) {
      continue;
    }

    const parts = dedupeParts([r.name, r.admin1, r.country]);
    const subtitleParts = dedupeParts([
      r.admin1 && r.admin1.toLowerCase() !== r.name.toLowerCase() ? r.admin1 : undefined,
      r.country && r.country.toLowerCase() !== r.name.toLowerCase() ? r.country : undefined,
    ]);

    const label = parts.join(', ').slice(0, 140);
    const normLabel = label.toLowerCase();
    if (!label || seenLabels.has(normLabel)) continue;
    seenLabels.add(normLabel);

    options.push({
      id: `om_${r.id || i}_${normLabel}`,
      name: r.name,
      subtitle: subtitleParts.join(', ') || r.country || 'Worldwide',
      label,
      placeType: r.feature_code?.startsWith('PPL') ? 'City / Town' : 'Place',
      latitude: r.latitude,
      longitude: r.longitude,
      country: r.country || '',
    });
  }

  return options;
}

/**
 * Searches real-world places worldwide (cities, towns, regions, landmarks, hotels)
 * using keyless Photon (OpenStreetMap) with automatic fallback to Open-Meteo Geocoding.
 */
export async function searchWorldLocations(
  rawQuery: string,
  signal?: AbortSignal
): Promise<WorldLocationOption[]> {
  const clean = rawQuery.trim();
  if (clean.length < 2) return [];

  const cacheKey = clean.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;

  let results: WorldLocationOption[] = [];
  try {
    results = await queryPhotonLocations(clean, signal);
  } catch (err) {
    if (signal?.aborted) throw err;
    results = [];
  }

  if (results.length === 0 && !signal?.aborted) {
    try {
      results = await queryOpenMeteoLocations(clean, signal);
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new Error('Unable to search worldwide locations. Please check your connection.');
    }
  }

  searchCache.set(cacheKey, results);
  return results;
}
