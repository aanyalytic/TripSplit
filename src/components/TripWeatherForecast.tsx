import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  MapPin,
  RefreshCw,
  Sun,
  Wind,
} from 'lucide-react';
import { formatTemp, getWeatherAdvisoryTip } from '../services/weatherService';
import { TripDayWeatherEntry, TripWeatherState } from './TripWeatherLoader';

interface TripWeatherForecastProps {
  weatherState: TripWeatherState | null;
  hasMapsApiKey: boolean;
  todayDateKey: string;
  onRefresh: () => void;
}

function WeatherGlyph({
  iconUri,
  conditionType,
  alt,
}: {
  iconUri: string | null;
  conditionType: string;
  alt: string;
}) {
  const [imgErr, setImgErr] = useState(false);

  if (iconUri && !imgErr) {
    return (
      <img
        src={iconUri}
        alt={alt}
        onError={() => setImgErr(true)}
        className="w-8 h-8 object-contain shrink-0"
      />
    );
  }

  const upper = conditionType.toUpperCase();
  if (upper.includes('THUNDER')) {
    return <CloudLightning className="w-7 h-7 text-amber-600 shrink-0" />;
  }
  if (upper.includes('RAIN') || upper.includes('SHOWER')) {
    return <CloudRain className="w-7 h-7 text-sky-600 shrink-0" />;
  }
  if (upper.includes('SNOW')) {
    return <CloudSnow className="w-7 h-7 text-sky-500 shrink-0" />;
  }
  if (upper.includes('FOG') || upper.includes('MIST')) {
    return <CloudFog className="w-7 h-7 text-slate-500 shrink-0" />;
  }
  if (upper.includes('PARTLY') || upper.includes('MOSTLY_CLEAR')) {
    return <CloudSun className="w-7 h-7 text-amber-500 shrink-0" />;
  }
  if (upper.includes('CLOUD') || upper.includes('OVERCAST')) {
    return <Cloud className="w-7 h-7 text-slate-500 shrink-0" />;
  }
  return <Sun className="w-7 h-7 text-amber-500 shrink-0" />;
}

export function TripWeatherForecast({
  weatherState,
  hasMapsApiKey,
  todayDateKey,
  onRefresh,
}: TripWeatherForecastProps) {
  const [unit, setUnit] = useState<'C' | 'F'>('C');
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  const days: TripDayWeatherEntry[] = weatherState?.days ?? [];

  useEffect(() => {
    if (days.length === 0) {
      setSelectedDayKey(null);
      return;
    }
    const preferred =
      days.find((d) => d.dateKey === todayDateKey) ??
      days.find((d) => Boolean(d.forecast)) ??
      days[0];
    setSelectedDayKey((prev) =>
      prev && days.some((d) => d.dateKey === prev) ? prev : preferred.dateKey
    );
  }, [days, todayDateKey]);

  if (!hasMapsApiKey) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-3 text-xs text-slate-600">
        <CloudSun className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Daily Trip Weather Forecast</h3>
          <p className="mt-1">
            Configure <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> to load real-time daily weather forecasts matched to each stop along your itinerary.
          </p>
        </div>
      </section>
    );
  }

  const loading = weatherState?.loading ?? true;
  const error = weatherState?.error ?? null;
  const hasAnyForecast = days.some((d) => Boolean(d.forecast));
  const selectedDay = days.find((d) => d.dateKey === selectedDayKey) ?? null;

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4 ts-card">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <CloudSun className="w-4 h-4 ts-accent-text" />
            Daily Trip Weather Forecast
          </h3>
          <p className="text-xs text-slate-500">
            Weather outlook for each day of your trip, matched to that day&apos;s scheduled stop. Select any day for details.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setUnit('C')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ts-press ${
                unit === 'C' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              °C
            </button>
            <button
              type="button"
              onClick={() => setUnit('F')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ts-press ${
                unit === 'F' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              °F
            </button>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors ts-press"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          {Array.from({ length: Math.min(6, Math.max(3, days.length || 4)) }).map((_, i) => (
            <div
              key={i}
              className="h-40 rounded-xl border border-slate-200 bg-slate-50/70 animate-pulse p-3.5"
            />
          ))}
        </div>
      ) : days.length === 0 ? (
        <p className="text-xs text-slate-500">
          Add trip dates and route stops to preview the daily weather outlook.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            {days.map((day) => {
              const isToday = day.dateKey === todayDateKey;
              const isSelected = day.dateKey === selectedDayKey;
              const isPast = day.dateKey < todayDateKey;
              const f = day.forecast;

              return (
                <button
                  key={`${day.dayNumber}-${day.dateKey}`}
                  type="button"
                  onClick={() => setSelectedDayKey(day.dateKey)}
                  className={`text-left rounded-xl border p-3.5 flex flex-col justify-between space-y-3 ts-card ts-press ${
                    isSelected
                      ? 'ts-soft-surface ts-accent-border ring-1'
                      : isToday
                      ? 'border-slate-300 bg-white'
                      : 'border-slate-200 bg-slate-50/40 hover:bg-white'
                  }`}
                  style={
                    isSelected
                      ? { ['--tw-ring-color' as string]: 'var(--ts-ring)' }
                      : undefined
                  }
                >
                  <div className="space-y-1.5 w-full">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-slate-900 tabular-nums">
                        Day {day.dayNumber} · {day.dateLabel}
                      </span>
                      {isToday && (
                        <span className="font-semibold ts-accent-text">Today</span>
                      )}
                    </div>

                    <p
                      className="text-xs font-medium ts-accent-text flex items-center gap-1 truncate"
                      title={day.locationQuery}
                    >
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="truncate">{day.resolvedLocationLabel}</span>
                    </p>
                  </div>

                  {f ? (
                    <>
                      <div className="flex items-center justify-between gap-2 pt-0.5 w-full">
                        <WeatherGlyph
                          iconUri={f.iconUri}
                          conditionType={f.conditionType}
                          alt={f.conditionText}
                        />
                        <div className="text-right">
                          <p className="text-base font-bold text-slate-900 font-mono tabular-nums">
                            {formatTemp(f.maxTempC, unit)}{' '}
                            <span className="text-xs font-normal text-slate-500">
                              / {formatTemp(f.minTempC, unit)}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-600 leading-tight line-clamp-1">
                            {f.conditionText}
                          </p>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-200/80 space-y-1.5 text-[11px] text-slate-600 w-full">
                        <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                          <span className="inline-flex items-center gap-1" title="Precipitation chance">
                            <Droplets className="w-3 h-3 text-sky-600" />
                            {f.precipChancePercent}%
                          </span>
                          {f.windKmh !== null && (
                            <span className="inline-flex items-center gap-1" title="Wind speed">
                              <Wind className="w-3 h-3 text-slate-500" />
                              {f.windKmh} km/h
                            </span>
                          )}
                          {f.uvIndex !== null && (
                            <span className="inline-flex items-center gap-1" title="UV Index">
                              <Sun className="w-3 h-3 text-amber-500" />
                              UV {f.uvIndex}
                            </span>
                          )}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="pt-2 border-t border-slate-200/70 text-[11px] text-slate-500 leading-relaxed">
                      {isPast
                        ? 'Past trip day — live forecast unavailable.'
                        : 'Forecast becomes available within 16 days of this date.'}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {selectedDay?.forecast && (
            <div className="ts-soft-surface border rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <p className="font-semibold text-slate-900">
                  Day {selectedDay.dayNumber} ({selectedDay.dateLabel}) · {selectedDay.resolvedLocationLabel}
                </p>
                <p className="text-slate-600">{getWeatherAdvisoryTip(selectedDay.forecast)}</p>
              </div>
              <div className="font-mono tabular-nums text-slate-700 shrink-0">
                High {formatTemp(selectedDay.forecast.maxTempC, unit)} · Low{' '}
                {formatTemp(selectedDay.forecast.minTempC, unit)} ·{' '}
                {selectedDay.forecast.precipChancePercent}% precip
              </div>
            </div>
          )}
        </>
      )}

      {!loading && !hasAnyForecast && days.length > 0 && !error && (
        <p className="text-xs text-slate-500">
          Daily weather forecasts appear automatically when your trip dates fall within the 16-day forecast window.
        </p>
      )}
    </section>
  );
}
