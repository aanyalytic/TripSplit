import { searchWorldLocations } from './locationService';

export type WeatherProviderSource = 'open-meteo';

export interface DailyForecastRecord {
  dateKey: string; // YYYY-MM-DD
  conditionText: string;
  conditionType: string;
  iconUri: string | null;
  maxTempC: number;
  minTempC: number;
  feelsLikeMaxC: number | null;
  feelsLikeMinC: number | null;
  precipChancePercent: number;
  precipType: string | null;
  humidityPercent: number | null;
  uvIndex: number | null;
  windKmh: number | null;
  sunriseIso: string | null;
  sunsetIso: string | null;
  source: WeatherProviderSource;
}

export interface LocationForecastBundle {
  locationQuery: string;
  resolvedLabel: string;
  latitude: number;
  longitude: number;
  daysByDate: Record<string, DailyForecastRecord>;
  source: WeatherProviderSource;
}

export interface GeocodedLocation {
  latitude: number;
  longitude: number;
  resolvedLabel: string;
}

const WMO_WEATHER_LABELS: Record<number, { text: string; type: string }> = {
  0: { text: 'Clear sky', type: 'CLEAR' },
  1: { text: 'Mainly clear', type: 'MOSTLY_CLEAR' },
  2: { text: 'Partly cloudy', type: 'PARTLY_CLOUDY' },
  3: { text: 'Overcast', type: 'CLOUDY' },
  45: { text: 'Foggy', type: 'FOG' },
  48: { text: 'Rime fog', type: 'FOG' },
  51: { text: 'Light drizzle', type: 'LIGHT_RAIN' },
  53: { text: 'Moderate drizzle', type: 'RAIN' },
  55: { text: 'Dense drizzle', type: 'RAIN' },
  61: { text: 'Light rain', type: 'LIGHT_RAIN' },
  63: { text: 'Moderate rain', type: 'RAIN' },
  65: { text: 'Heavy rain', type: 'HEAVY_RAIN' },
  71: { text: 'Light snow', type: 'LIGHT_SNOW' },
  73: { text: 'Snowfall', type: 'SNOW' },
  75: { text: 'Heavy snow', type: 'HEAVY_SNOW' },
  80: { text: 'Rain showers', type: 'RAIN_SHOWERS' },
  81: { text: 'Moderate showers', type: 'RAIN_SHOWERS' },
  82: { text: 'Heavy showers', type: 'HEAVY_RAIN' },
  95: { text: 'Thunderstorm', type: 'THUNDERSTORM' },
  96: { text: 'Storm with hail', type: 'THUNDERSTORM' },
  99: { text: 'Severe thunderstorm', type: 'THUNDERSTORM' },
};

interface OpenMeteoGeocodingResult {
  name?: string;
  latitude?: number;
  longitude?: number;
  country?: string;
  country_code?: string;
  admin1?: string;
}

function buildGeocodingCandidates(query: string): string[] {
  const clean = query.trim();
  if (!clean) return [];

  const candidates = new Set<string>();
  candidates.add(clean);

  const parts = clean
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length >= 2);

  if (parts.length >= 2) {
    candidates.add(`${parts[0]}, ${parts[parts.length - 1]}`);
    candidates.add(parts[0]);
  }
  for (let i = 1; i < parts.length; i += 1) {
    candidates.add(parts[i]);
  }

  return Array.from(candidates);
}

/**
 * Resolves a human-readable location string (city, address, or landmark) to coordinates
 * using Open-Meteo Geocoding with Photon fallback for landmarks and venues.
 */
export async function geocodeLocationOpenMeteo(
  locationQuery: string
): Promise<GeocodedLocation | null> {
  const candidates = buildGeocodingCandidates(locationQuery);
  for (const candidate of candidates) {
    const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
    url.searchParams.set('name', candidate);
    url.searchParams.set('count', '1');
    url.searchParams.set('language', 'en');
    url.searchParams.set('format', 'json');

    const res = await fetch(url.toString());
    if (!res.ok) continue;

    const json = (await res.json().catch(() => null)) as {
      results?: OpenMeteoGeocodingResult[];
    } | null;

    const first = json?.results?.[0];
    if (
      first &&
      typeof first.latitude === 'number' &&
      typeof first.longitude === 'number'
    ) {
      const label = first.name
        ? first.country_code
          ? `${first.name}, ${first.country_code}`
          : first.name
        : candidate;
      return {
        latitude: first.latitude,
        longitude: first.longitude,
        resolvedLabel: label,
      };
    }
  }

  try {
    const fallbackMatches = await searchWorldLocations(locationQuery);
    const top = fallbackMatches[0];
    if (top) {
      return {
        latitude: top.latitude,
        longitude: top.longitude,
        resolvedLabel: top.country ? `${top.name}, ${top.country}` : top.name,
      };
    }
  } catch {
    // Ignore fallback error
  }

  return null;
}

/**
 * Fetches up to 16 days of deterministic daily forecast data using Open-Meteo.
 */
async function fetchOpenMeteoForecast(
  latitude: number,
  longitude: number
): Promise<Record<string, DailyForecastRecord>> {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', latitude.toFixed(4));
  url.searchParams.set('longitude', longitude.toFixed(4));
  url.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,uv_index_max'
  );
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('forecast_days', '16');

  const res = await fetch(url.toString());
  if (!res.ok) {
    throw new Error(`Weather forecast unavailable (${res.status}).`);
  }

  const json = (await res.json()) as {
    daily?: {
      time?: string[];
      weather_code?: number[];
      temperature_2m_max?: number[];
      temperature_2m_min?: number[];
      precipitation_probability_max?: number[];
      wind_speed_10m_max?: number[];
      uv_index_max?: number[];
    };
  };

  const daily = json.daily;
  if (!daily?.time || !Array.isArray(daily.time)) {
    return {};
  }

  const out: Record<string, DailyForecastRecord> = {};
  for (let i = 0; i < daily.time.length; i += 1) {
    const dateKey = daily.time[i];
    const maxT = daily.temperature_2m_max?.[i];
    const minT = daily.temperature_2m_min?.[i];
    if (!dateKey || typeof maxT !== 'number' || typeof minT !== 'number') continue;

    const code = daily.weather_code?.[i] ?? 0;
    const mapped = WMO_WEATHER_LABELS[code] ?? { text: 'Clear / Variable', type: 'PARTLY_CLOUDY' };

    out[dateKey] = {
      dateKey,
      conditionText: mapped.text,
      conditionType: mapped.type,
      iconUri: null,
      maxTempC: Math.round(maxT * 10) / 10,
      minTempC: Math.round(minT * 10) / 10,
      feelsLikeMaxC: null,
      feelsLikeMinC: null,
      precipChancePercent: Math.round(daily.precipitation_probability_max?.[i] ?? 0),
      precipType: null,
      humidityPercent: null,
      uvIndex:
        typeof daily.uv_index_max?.[i] === 'number'
          ? Math.round(daily.uv_index_max[i])
          : null,
      windKmh:
        typeof daily.wind_speed_10m_max?.[i] === 'number'
          ? Math.round(daily.wind_speed_10m_max[i])
          : null,
      sunriseIso: null,
      sunsetIso: null,
      source: 'open-meteo',
    };
  }
  return out;
}

export async function fetchForecastForCoordinates(params: {
  latitude: number;
  longitude: number;
}): Promise<{
  daysByDate: Record<string, DailyForecastRecord>;
  source: WeatherProviderSource;
}> {
  const daysByDate = await fetchOpenMeteoForecast(params.latitude, params.longitude);
  return {
    daysByDate,
    source: 'open-meteo',
  };
}

export function formatTemp(celsius: number, unit: 'C' | 'F'): string {
  if (!Number.isFinite(celsius)) return '—';
  const val = unit === 'F' ? (celsius * 9) / 5 + 32 : celsius;
  return `${Math.round(val)}°`;
}

export function getWeatherAdvisoryTip(record: DailyForecastRecord): string {
  if (record.conditionType.includes('THUNDERSTORM')) {
    return 'Storm risk — keep indoor backup plans ready';
  }
  if (record.precipChancePercent >= 50 || record.conditionType.includes('RAIN')) {
    return 'High rain chance — carry an umbrella or rain shell';
  }
  if (record.maxTempC >= 34) {
    return 'Hot afternoon — carry water & sun protection';
  }
  if (record.minTempC <= 10) {
    return 'Cold morning/evening — pack a warm jacket';
  }
  if ((record.uvIndex ?? 0) >= 7) {
    return 'Strong UV — wear sunscreen & sunglasses';
  }
  return 'Comfortable conditions for sightseeing & transit';
}
