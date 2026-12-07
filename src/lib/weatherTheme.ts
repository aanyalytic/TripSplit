import { CSSProperties } from 'react';
import { Trip, TripStop } from '../types/trip';
import { TripWeatherState } from '../components/TripWeatherLoader';

export type WeatherThemeId = 'sunny' | 'coastal' | 'alpine' | 'rainy' | 'temperate';

export interface WeatherTheme {
  id: WeatherThemeId;
  label: string;
  atmosphereHint: string;
  accentHex: string;
  accentHoverHex: string;
  accentTextHex: string;
  softHex: string;
  softBorderHex: string;
  bgHex: string;
  heroGlowGradient: string;
  cssVars: CSSProperties;
}

const COASTAL_PATTERN =
  /goa|bali|maldives|phuket|miami|hawaii|honolulu|maui|cancun|santorini|amalfi|beach|island|coast|kerala|kochi|alleppey|varkala|kovalam|pondicherry|andaman|nicobar|nice|barcelona|dubrovnik|okinawa|sydney|gold coast|lagos|mauritius|seychelles|zanzibar/i;

const ALPINE_PATTERN =
  /zurich|zürich|swiss|switzerland|alps|alpine|zermatt|interlaken|lucerne|luzern|geneva|bern|grindelwald|chamonix|innsbruck|salzburg|banff|jasper|whistler|aspen|queenstown|patagonia|manali|shimla|leh|ladakh|spiti|gulmarg|kashmir|sikkim|gangtok|darjeeling|nepal|kathmandu|pokhara|reykjavik|iceland|oslo|bergen|tromso|mountain|glacier/i;

const DESERT_SUNNY_PATTERN =
  /jaipur|jaisalmer|jodhpur|udaipur|bikaner|rajasthan|desert|dubai|abu dhabi|doha|muscat|riyadh|cairo|luxor|marrakesh|marrakech|fez|phoenix|scottsdale|las vegas|tucson|palm springs|atacama|petra/i;

const RAINY_MIST_PATTERN =
  /munnar|cherrapunji|mawsynram|shillong|coorg|kodagu|wayanad|seattle|vancouver|portland|london|edinburgh|dublin|galway|bergen|hilo|rainforest/i;

function buildThemeObject(config: {
  id: WeatherThemeId;
  label: string;
  atmosphereHint: string;
  bgHex: string;
  glowRgba: string;
  accentHex: string;
  accentHoverHex: string;
  accentTextHex: string;
  accentWarmHex: string;
  softHex: string;
  softBorderHex: string;
  ringRgba: string;
  heroGlowGradient: string;
}): WeatherTheme {
  const cssVars = {
    '--ts-bg': config.bgHex,
    '--ts-bg-glow': config.glowRgba,
    '--ts-accent': config.accentHex,
    '--ts-accent-hover': config.accentHoverHex,
    '--ts-accent-text': config.accentTextHex,
    '--ts-accent-warm': config.accentWarmHex,
    '--ts-soft': config.softHex,
    '--ts-soft-border': config.softBorderHex,
    '--ts-ring': config.ringRgba,
  } as CSSProperties;

  return {
    id: config.id,
    label: config.label,
    atmosphereHint: config.atmosphereHint,
    accentHex: config.accentHex,
    accentHoverHex: config.accentHoverHex,
    accentTextHex: config.accentTextHex,
    softHex: config.softHex,
    softBorderHex: config.softBorderHex,
    bgHex: config.bgHex,
    heroGlowGradient: config.heroGlowGradient,
    cssVars,
  };
}

export function resolveWeatherTheme(
  weatherState: TripWeatherState | null,
  trip: Trip | null,
  stops: TripStop[],
  todayDateKey: string
): WeatherTheme {
  const locationText = [
    trip?.destination || '',
    ...stops.filter((s) => s.stopType !== 'origin').map((s) => `${s.name} ${s.location}`),
  ].join(' ');

  const isCoastal = COASTAL_PATTERN.test(locationText);
  const isAlpine = ALPINE_PATTERN.test(locationText);
  const isDesertSunny = DESERT_SUNNY_PATTERN.test(locationText);
  const isRainyRegion = RAINY_MIST_PATTERN.test(locationText);

  // Pick representative forecast: prefer today's forecasted day, else first/median forecasted day
  const forecastedDays = (weatherState?.days ?? []).filter((d) => Boolean(d.forecast));
  const todayForecast = forecastedDays.find((d) => d.dateKey === todayDateKey)?.forecast ?? null;

  let avgMaxC: number | null = null;
  let avgMinC: number | null = null;
  let maxPrecip = 0;
  let dominantCondition = '';
  let sampleTempLabel = '';

  if (todayForecast) {
    avgMaxC = todayForecast.maxTempC;
    avgMinC = todayForecast.minTempC;
    maxPrecip = todayForecast.precipChancePercent;
    dominantCondition = `${todayForecast.conditionType} ${todayForecast.conditionText}`.toUpperCase();
    sampleTempLabel = `${Math.round(todayForecast.maxTempC)}°C · ${todayForecast.conditionText}`;
  } else if (forecastedDays.length > 0) {
    avgMaxC =
      forecastedDays.reduce((acc, d) => acc + (d.forecast?.maxTempC ?? 0), 0) /
      forecastedDays.length;
    avgMinC =
      forecastedDays.reduce((acc, d) => acc + (d.forecast?.minTempC ?? 0), 0) /
      forecastedDays.length;
    maxPrecip = Math.max(...forecastedDays.map((d) => d.forecast?.precipChancePercent ?? 0));
    const rep = forecastedDays[Math.floor(forecastedDays.length / 2)].forecast!;
    dominantCondition = `${rep.conditionType} ${rep.conditionText}`.toUpperCase();
    sampleTempLabel = `~${Math.round(avgMaxC)}°C · ${rep.conditionText}`;
  }

  let selectedId: WeatherThemeId = 'temperate';

  if (avgMaxC !== null && avgMinC !== null) {
    const isRainOrStorm =
      /RAIN|SHOWER|THUNDER|STORM|DRIZZLE|FOG|MIST/.test(dominantCondition) || maxPrecip >= 45;
    const isColdOrSnow =
      /SNOW|SLEET|ICE|FREEZ|HAIL/.test(dominantCondition) || avgMinC <= 8 || avgMaxC <= 16;
    const isHotOrSunny =
      avgMaxC >= 29 ||
      (/CLEAR|SUNNY/.test(dominantCondition) && avgMaxC >= 24 && !isCoastal);

    if (isColdOrSnow || (isAlpine && avgMaxC <= 21 && !isRainOrStorm)) {
      selectedId = 'alpine';
    } else if (isRainOrStorm) {
      selectedId = 'rainy';
    } else if (isCoastal && avgMaxC >= 19) {
      selectedId = 'coastal';
    } else if (isHotOrSunny || (isDesertSunny && avgMaxC >= 22)) {
      selectedId = 'sunny';
    } else {
      selectedId = 'temperate';
    }
  } else {
    // Biome fallback when dates are outside the 16-day live forecast window
    if (isAlpine) selectedId = 'alpine';
    else if (isCoastal) selectedId = 'coastal';
    else if (isDesertSunny) selectedId = 'sunny';
    else if (isRainyRegion) selectedId = 'rainy';
    else selectedId = 'temperate';
  }

  switch (selectedId) {
    case 'sunny':
      return buildThemeObject({
        id: 'sunny',
        label: 'Sunlit Sandstone',
        atmosphereHint: sampleTempLabel || 'Warm sunny destination palette',
        bgHex: '#FCF9F3',
        glowRgba: 'rgba(180, 83, 9, 0.08)',
        accentHex: '#B45309',
        accentHoverHex: '#92400E',
        accentTextHex: '#92400E',
        accentWarmHex: '#D97706',
        softHex: '#FFFBEB',
        softBorderHex: '#FDE68A',
        ringRgba: 'rgba(180, 83, 9, 0.35)',
        heroGlowGradient: 'linear-gradient(135deg, #FFFFFF 0%, #FFFBF2 60%, #FEF3C7 100%)',
      });

    case 'coastal':
      return buildThemeObject({
        id: 'coastal',
        label: 'Coastal Aqua',
        atmosphereHint: sampleTempLabel || 'Coastal breeze destination palette',
        bgHex: '#F3FAFA',
        glowRgba: 'rgba(14, 116, 144, 0.09)',
        accentHex: '#0E7490',
        accentHoverHex: '#155E75',
        accentTextHex: '#155E75',
        accentWarmHex: '#0891B2',
        softHex: '#ECFEFF',
        softBorderHex: '#A5F3FC',
        ringRgba: 'rgba(14, 116, 144, 0.35)',
        heroGlowGradient: 'linear-gradient(135deg, #FFFFFF 0%, #F2FCFD 60%, #E0F7FA 100%)',
      });

    case 'alpine':
      return buildThemeObject({
        id: 'alpine',
        label: 'Alpine Sky',
        atmosphereHint: sampleTempLabel || 'Crisp mountain & alpine palette',
        bgHex: '#F4F8FC',
        glowRgba: 'rgba(3, 105, 161, 0.09)',
        accentHex: '#0369A1',
        accentHoverHex: '#075985',
        accentTextHex: '#075985',
        accentWarmHex: '#0284C7',
        softHex: '#F0F9FF',
        softBorderHex: '#BAE6FD',
        ringRgba: 'rgba(3, 105, 161, 0.35)',
        heroGlowGradient: 'linear-gradient(135deg, #FFFFFF 0%, #F3F9FF 60%, #E0F2FE 100%)',
      });

    case 'rainy':
      return buildThemeObject({
        id: 'rainy',
        label: 'Cozy Slate & Amber',
        atmosphereHint: sampleTempLabel || 'Mild rainy & cozy slate palette',
        bgHex: '#F5F7FA',
        glowRgba: 'rgba(51, 65, 85, 0.08)',
        accentHex: '#334155',
        accentHoverHex: '#1E293B',
        accentTextHex: '#334155',
        accentWarmHex: '#D97706',
        softHex: '#FFFBEB',
        softBorderHex: '#FDE68A',
        ringRgba: 'rgba(51, 65, 85, 0.35)',
        heroGlowGradient: 'linear-gradient(135deg, #FFFFFF 0%, #F6F8FB 65%, #FEF3C7 100%)',
      });

    case 'temperate':
    default:
      return buildThemeObject({
        id: 'temperate',
        label: 'Verdant Emerald',
        atmosphereHint: sampleTempLabel || 'Balanced seasonal travel palette',
        bgHex: '#F6F9FA',
        glowRgba: 'rgba(15, 118, 110, 0.08)',
        accentHex: '#0F766E',
        accentHoverHex: '#115E59',
        accentTextHex: '#115E59',
        accentWarmHex: '#0D9488',
        softHex: '#F0FDFA',
        softBorderHex: '#99F6E4',
        ringRgba: 'rgba(15, 118, 110, 0.35)',
        heroGlowGradient: 'linear-gradient(135deg, #FFFFFF 0%, #F4FBF9 65%, #CCFBF1 100%)',
      });
  }
}
