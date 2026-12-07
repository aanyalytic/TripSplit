export type WeatherProviderSource = 'google' | 'open-meteo';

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

interface GoogleWeatherForecastDay {
  displayDate?: {
    year?: number;
    month?: number;
    day?: number;
  };
  daytimeForecast?: {
    weatherCondition?: {
      iconBaseUri?: string;
      description?: { text?: string };
      type?: string;
    };
    relativeHumidity?: number;
    uvIndex?: number;
    precipitation?: {
      probability?: {
        percent?: number;
        type?: string;
      };
    };
    wind?: {
      speed?: {
        value?: number;
        unit?: string;
      };
    };
  };
  nighttimeForecast?: {
    weatherCondition?: {
      iconBaseUri?: string;
      description?: { text?: string };
      type?: string;
    };
    relativeHumidity?: number;
    precipitation?: {
      probability?: {
        percent?: number;
        type?: string;
      };
    };
  };
  maxTemperature?: { degrees?: number };
  minTemperature?: { degrees?: number };
  feelsLikeMaxTemperature?: { degrees?: number };
  feelsLikeMinTemperature?: { degrees?: number };
  sunEvents?: {
    sunriseTime?: string;
    sunsetTime?: string;
  };
}

interface GoogleWeatherResponse {
  forecastDays?: GoogleWeatherForecastDay[];
  nextPageToken?: string;
  error?: {
    code?: number;
    status?: string;
    message?: string;
  };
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

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toDisplayDateKey(d?: { year?: number; month?: number; day?: number }): string | null {
  if (!d?.year || !d?.month || !d?.day) return null;
  return `${d.year}-${pad2(d.month)}-${pad2(d.day)}`;
}

function convertWindToKmh(value: number | undefined, unit: string | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (unit === 'MILES_PER_HOUR') return Math.round(value * 1.60934);
  return Math.round(value);
}

export class WeatherQuotaExceededError extends Error {
  constructor(message = 'Google Maps Platform Weather API quota reached.') {
    super(message);
    this.name = 'WeatherQuotaExceededError';
  }
}

class GoogleWeatherServiceUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleWeatherServiceUnavailableError';
  }
}

/**
 * Fetches up to 10 days of daily forecast from the Google Maps Platform Weather API.
 */
async function fetchGoogleDailyForecast(
  apiKey: string,
  latitude: number,
  longitude: number
): Promise<Record<string, DailyForecastRecord>> {
  const daysByDate: Record<string, DailyForecastRecord> = {};
  let pageToken: string | undefined;
  let pagesFetched = 0;

  do {
    const url = new URL('https://weather.googleapis.com/v1/forecast/days:lookup');
    url.searchParams.append('key', apiKey);
    url.searchParams.append('location.latitude', String(latitude));
    url.searchParams.append('location.longitude', String(longitude));
    url.searchParams.append('days', '10');
    url.searchParams.append('pageSize', '10');
    if (pageToken) {
      url.searchParams.append('pageToken', pageToken);
    }

    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      },
    });

    const data = (await res.json().catch(() => null)) as GoogleWeatherResponse | null;

    if (res.status === 429 || data?.error?.status === 'RESOURCE_EXHAUSTED') {
      throw new WeatherQuotaExceededError(
        data?.error?.message || 'Google Maps Platform Weather quota reached.'
      );
    }

    if (!res.ok) {
      const msg = data?.error?.message || `Weather API error ${res.status}`;
      if (res.status === 403 || res.status === 400 || res.status === 404) {
        throw new GoogleWeatherServiceUnavailableError(msg);
      }
      throw new Error(msg);
    }

    const forecastDays = Array.isArray(data?.forecastDays) ? data.forecastDays : [];
    for (const entry of forecastDays) {
      const dateKey = toDisplayDateKey(entry.displayDate);
      if (!dateKey) continue;

      const dayCond = entry.daytimeForecast?.weatherCondition;
      const nightCond = entry.nighttimeForecast?.weatherCondition;
      const conditionText =
        dayCond?.description?.text || nightCond?.description?.text || 'Forecast available';
      const conditionType = dayCond?.type || nightCond?.type || 'CLEAR';
      const iconBaseUri = dayCond?.iconBaseUri || nightCond?.iconBaseUri;

      const maxTempC = entry.maxTemperature?.degrees;
      const minTempC = entry.minTemperature?.degrees;
      if (typeof maxTempC !== 'number' || typeof minTempC !== 'number') continue;

      const dayPrecip = entry.daytimeForecast?.precipitation?.probability?.percent ?? 0;
      const nightPrecip = entry.nighttimeForecast?.precipitation?.probability?.percent ?? 0;

      daysByDate[dateKey] = {
        dateKey,
        conditionText,
        conditionType,
        iconUri: iconBaseUri ? `${iconBaseUri}.svg` : null,
        maxTempC: Math.round(maxTempC * 10) / 10,
        minTempC: Math.round(minTempC * 10) / 10,
        feelsLikeMaxC:
          typeof entry.feelsLikeMaxTemperature?.degrees === 'number'
            ? Math.round(entry.feelsLikeMaxTemperature.degrees * 10) / 10
            : null,
        feelsLikeMinC:
          typeof entry.feelsLikeMinTemperature?.degrees === 'number'
            ? Math.round(entry.feelsLikeMinTemperature.degrees * 10) / 10
            : null,
        precipChancePercent: Math.max(dayPrecip, nightPrecip),
        precipType: entry.daytimeForecast?.precipitation?.probability?.type ?? null,
        humidityPercent:
          typeof entry.daytimeForecast?.relativeHumidity === 'number'
            ? Math.round(entry.daytimeForecast.relativeHumidity)
            : null,
        uvIndex:
          typeof entry.daytimeForecast?.uvIndex === 'number'
            ? Math.round(entry.daytimeForecast.uvIndex)
            : null,
        windKmh: convertWindToKmh(
          entry.daytimeForecast?.wind?.speed?.value,
          entry.daytimeForecast?.wind?.speed?.unit
        ),
        sunriseIso: entry.sunEvents?.sunriseTime ?? null,
        sunsetIso: entry.sunEvents?.sunsetTime ?? null,
        source: 'google',
      };
    }

    pageToken = data?.nextPageToken;
    pagesFetched += 1;
  } while (pageToken && pagesFetched < 3);

  return daysByDate;
}

/**
 * Extends forecast coverage up to 16 days (or acts as backup when Weather API
 * is not enabled on an API key) using deterministic meteorological data.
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
    throw new Error(`Extended forecast unavailable (${res.status}).`);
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
  apiKey: string;
  latitude: number;
  longitude: number;
  neededDateKeys: string[];
}): Promise<{
  daysByDate: Record<string, DailyForecastRecord>;
  source: WeatherProviderSource;
}> {
  const { apiKey, latitude, longitude, neededDateKeys } = params;

  let googleDays: Record<string, DailyForecastRecord> = {};
  let primarySource: WeatherProviderSource = 'google';
  let googleUnavailable = !apiKey;

  if (apiKey) {
    try {
      googleDays = await fetchGoogleDailyForecast(apiKey, latitude, longitude);
    } catch (err) {
      if (err instanceof WeatherQuotaExceededError) {
        throw err;
      }
      if (err instanceof GoogleWeatherServiceUnavailableError) {
        googleUnavailable = true;
        primarySource = 'open-meteo';
      } else {
        googleUnavailable = true;
        primarySource = 'open-meteo';
      }
    }
  }

  const missingDates = neededDateKeys.some((d) => !googleDays[d]);
  if (googleUnavailable || missingDates) {
    try {
      const extendedDays = await fetchOpenMeteoForecast(latitude, longitude);
      return {
        daysByDate: { ...extendedDays, ...googleDays },
        source: Object.keys(googleDays).length > 0 ? 'google' : 'open-meteo',
      };
    } catch (fallbackErr) {
      if (Object.keys(googleDays).length > 0) {
        return { daysByDate: googleDays, source: 'google' };
      }
      throw fallbackErr;
    }
  }

  return {
    daysByDate: googleDays,
    source: primarySource,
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
