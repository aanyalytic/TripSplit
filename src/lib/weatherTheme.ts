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
  glowSecondaryRgba: string;
  headerBgRgba: string;
  toolbarBgRgba: string;
  surfaceTintHex: string;
  borderHex: string;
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
    '--ts-bg-glow-secondary': config.glowSecondaryRgba,
    '--ts-header-bg': config.headerBgRgba,
    '--ts-toolbar-bg': config.toolbarBgRgba,
    '--ts-surface-tint': config.surfaceTintHex,
    '--ts-border': config.borderHex,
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
        bgHex: '#F7EFE1',
        glowRgba: 'rgba(217, 119, 6, 0.16)',
        glowSecondaryRgba: 'rgba(245, 158, 11, 0.11)',
        headerBgRgba: 'rgba(255, 250, 240, 0.88)',
        toolbarBgRgba: 'rgba(254, 244, 224, 0.78)',
        surfaceTintHex: '#EFE2C9',
        borderHex: '#E5D3B3',
        accentHex: '#B45309',
        accentHoverHex: '#92400E',
        accentTextHex: '#92400E',
        accentWarmHex: '#D97706',
        softHex: '#FEF5E0',
        softBorderHex: '#FCD38A',
        ringRgba: 'rgba(180, 83, 9, 0.35)',
        heroGlowGradient: 'linear-gradient(135deg, #FFFDF9 0%, #FDF2DA 55%, #FCE6BA 100%)',
      });

    case 'coastal':
      return buildThemeObject({
        id: 'coastal',
        label: 'Coastal Aqua',
        atmosphereHint: sampleTempLabel || 'Coastal breeze destination palette',
        bgHex: '#E7F5F7',
        glowRgba: 'rgba(8, 145, 178, 0.17)',
        glowSecondaryRgba: 'rgba(20, 184, 166, 0.12)',
        headerBgRgba: 'rgba(245, 252, 253, 0.88)',
        toolbarBgRgba: 'rgba(232, 248, 250, 0.8)',
        surfaceTintHex: '#D5EEF2',
        borderHex: '#B9E1E8',
        accentHex: '#0E7490',
        accentHoverHex: '#155E75',
        accentTextHex: '#155E75',
        accentWarmHex: '#0891B2',
        softHex: '#E3F8FB',
        softBorderHex: '#99E6F2',
        ringRgba: 'rgba(14, 116, 144, 0.35)',
        heroGlowGradient: 'linear-gradient(135deg, #FFFFFF 0%, #E7F9FC 55%, #CCF0F5 100%)',
      });

    case 'alpine':
      return buildThemeObject({
        id: 'alpine',
        label: 'Alpine Sky',
        atmosphereHint: sampleTempLabel || 'Crisp mountain & alpine palette',
        bgHex: '#EAF2FA',
        glowRgba: 'rgba(2, 132, 199, 0.16)',
        glowSecondaryRgba: 'rgba(99, 102, 241, 0.09)',
        headerBgRgba: 'rgba(246, 250, 255, 0.88)',
        toolbarBgRgba: 'rgba(234, 244, 253, 0.8)',
        surfaceTintHex: '#D8E7F6',
        borderHex: '#BFDBFE',
        accentHex: '#0369A1',
        accentHoverHex: '#075985',
        accentTextHex: '#075985',
        accentWarmHex: '#0284C7',
        softHex: '#E6F3FF',
        softBorderHex: '#A5D8FA',
        ringRgba: 'rgba(3, 105, 161, 0.35)',
        heroGlowGradient: 'linear-gradient(135deg, #FFFFFF 0%, #EAF4FF 55%, #D4E9FD 100%)',
      });

    case 'rainy':
      return buildThemeObject({
        id: 'rainy',
        label: 'Cozy Slate & Amber',
        atmosphereHint: sampleTempLabel || 'Mild rainy & cozy slate palette',
        bgHex: '#EBEEF3',
        glowRgba: 'rgba(71, 85, 105, 0.15)',
        glowSecondaryRgba: 'rgba(217, 119, 6, 0.1)',
        headerBgRgba: 'rgba(248, 249, 252, 0.88)',
        toolbarBgRgba: 'rgba(238, 241, 247, 0.82)',
        surfaceTintHex: '#DCE2EB',
        borderHex: '#CBD5E1',
        accentHex: '#334155',
        accentHoverHex: '#1E293B',
        accentTextHex: '#1E293B',
        accentWarmHex: '#D97706',
        softHex: '#FEF5E4',
        softBorderHex: '#FCD58D',
        ringRgba: 'rgba(51, 65, 85, 0.35)',
        heroGlowGradient: 'linear-gradient(135deg, #FFFFFF 0%, #EEF1F6 58%, #FCEFD3 100%)',
      });

    case 'temperate':
    default:
      return buildThemeObject({
        id: 'temperate',
        label: 'Verdant Emerald',
        atmosphereHint: sampleTempLabel || 'Balanced seasonal travel palette',
        bgHex: '#EBF4F2',
        glowRgba: 'rgba(13, 148, 136, 0.15)',
        glowSecondaryRgba: 'rgba(16, 185, 129, 0.1)',
        headerBgRgba: 'rgba(247, 252, 250, 0.88)',
        toolbarBgRgba: 'rgba(235, 247, 244, 0.8)',
        surfaceTintHex: '#D8EBE6',
        borderHex: '#BDE0D7',
        accentHex: '#0F766E',
        accentHoverHex: '#115E59',
        accentTextHex: '#115E59',
        accentWarmHex: '#0D9488',
        softHex: '#E5F8F4',
        softBorderHex: '#94E8D8',
        ringRgba: 'rgba(15, 118, 110, 0.35)',
        heroGlowGradient: 'linear-gradient(135deg, #FFFFFF 0%, #EBF9F6 55%, #D3F2EA 100%)',
      });
  }
}
