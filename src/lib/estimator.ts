import {
  EstimatedMemberBill,
  FoodPreference,
  LuxuryTier,
  TravelMode,
  TripMember,
  TripStop,
  UpfrontBenchmarkProfile,
} from '../types/trip';
import { convertCurrency, roundCurrency } from './currency';
import { TRAVEL_MODE_LABELS } from './routeEngine';

/**
 * India standard-circuit baseline nightly stay and daily food rates anchored in INR (1.0x),
 * scaled deterministically by destination/route-path cost-of-travel index and route travel mode,
 * then converted deterministically into any trip baseCurrency.
 */
const STAY_PER_NIGHT_INR: Record<LuxuryTier, number> = {
  budget: 1400,
  standard: 3400,
  luxury: 8500,
};

const FOOD_PER_DAY_INR: Record<FoodPreference, number> = {
  veg: 850,
  'non-veg': 1250,
  vegan: 1050,
  jain: 900,
};

export const LUXURY_TIER_LABELS: Record<LuxuryTier, string> = {
  budget: 'Budget (Hostels / Guesthouses)',
  standard: 'Standard (3-Star / Boutique)',
  luxury: 'Luxury (Heritage / 5-Star)',
};

export const FOOD_PREFERENCE_LABELS: Record<FoodPreference, string> = {
  veg: 'Vegetarian',
  'non-veg': 'Non-Vegetarian',
  vegan: 'Vegan',
  jain: 'Jain',
};

interface RegionBenchmarkRule {
  label: string;
  stay: number;
  food: number;
  keywords: string[];
}

const REGION_BENCHMARK_RULES: RegionBenchmarkRule[] = [
  // Ultra-high cost destinations
  {
    label: 'Switzerland',
    stay: 4.0,
    food: 4.2,
    keywords: ['switzerland', 'zurich', 'zürich', 'geneva', 'interlaken', 'zermatt', 'lucerne', 'basel', 'bern', 'lausanne', 'grindelwald'],
  },
  {
    label: 'Iceland',
    stay: 3.9,
    food: 4.0,
    keywords: ['iceland', 'reykjavik', 'reykjavík', 'akureyri'],
  },
  {
    label: 'Norway',
    stay: 3.6,
    food: 3.9,
    keywords: ['norway', 'oslo', 'bergen', 'tromso', 'tromsø', 'stavanger'],
  },
  {
    label: 'Monaco',
    stay: 4.4,
    food: 3.9,
    keywords: ['monaco', 'monte carlo'],
  },
  {
    label: 'Maldives',
    stay: 4.2,
    food: 3.2,
    keywords: ['maldives', 'male', 'malé', 'maafushi', 'hulhumale'],
  },
  {
    label: 'Major US Metro',
    stay: 3.8,
    food: 3.4,
    keywords: ['new york', 'manhattan', 'brooklyn', 'san francisco', 'honolulu', 'hawaii', 'maui'],
  },
  {
    label: 'London',
    stay: 3.4,
    food: 3.0,
    keywords: ['london'],
  },
  {
    label: 'Singapore',
    stay: 3.1,
    food: 2.3,
    keywords: ['singapore', 'sentosa'],
  },

  // High-cost regions
  {
    label: 'United States',
    stay: 3.1,
    food: 3.0,
    keywords: ['usa', 'united states', 'los angeles', 'chicago', 'miami', 'seattle', 'boston', 'las vegas', 'austin', 'washington', 'orlando', 'san diego', 'denver'],
  },
  {
    label: 'Canada',
    stay: 2.8,
    food: 2.7,
    keywords: ['canada', 'toronto', 'vancouver', 'montreal', 'banff', 'calgary', 'quebec', 'ottawa'],
  },
  {
    label: 'United Kingdom',
    stay: 2.7,
    food: 2.6,
    keywords: ['united kingdom', 'uk', 'england', 'scotland', 'edinburgh', 'manchester', 'birmingham', 'liverpool', 'oxford', 'cambridge', 'glasgow', 'bath'],
  },
  {
    label: 'France',
    stay: 2.9,
    food: 2.7,
    keywords: ['france', 'paris', 'nice', 'lyon', 'cannes', 'marseille', 'chamonix', 'bordeaux', 'strasbourg'],
  },
  {
    label: 'Netherlands',
    stay: 2.9,
    food: 2.6,
    keywords: ['netherlands', 'holland', 'amsterdam', 'rotterdam', 'utrecht', 'hague'],
  },
  {
    label: 'Nordic Europe',
    stay: 2.9,
    food: 3.1,
    keywords: ['denmark', 'copenhagen', 'sweden', 'stockholm', 'gothenburg', 'finland', 'helsinki', 'lapland', 'rovaniemi'],
  },
  {
    label: 'Western & Central Europe',
    stay: 2.6,
    food: 2.5,
    keywords: ['germany', 'berlin', 'munich', 'frankfurt', 'hamburg', 'cologne', 'austria', 'vienna', 'salzburg', 'innsbruck', 'belgium', 'brussels', 'bruges', 'ireland', 'dublin', 'galway'],
  },
  {
    label: 'Southern Europe',
    stay: 2.5,
    food: 2.3,
    keywords: ['italy', 'rome', 'venice', 'milan', 'florence', 'amalfi', 'naples', 'como', 'spain', 'barcelona', 'madrid', 'seville', 'ibiza', 'mallorca', 'granada'],
  },
  {
    label: 'Australia & New Zealand',
    stay: 2.7,
    food: 2.8,
    keywords: ['australia', 'sydney', 'melbourne', 'brisbane', 'perth', 'gold coast', 'cairns', 'new zealand', 'auckland', 'queenstown', 'wellington', 'christchurch'],
  },
  {
    label: 'Japan',
    stay: 2.5,
    food: 2.2,
    keywords: ['japan', 'tokyo', 'kyoto', 'osaka', 'sapporo', 'hiroshima', 'nara', 'hakone', 'fukuoka', 'shibuya', 'shinjuku'],
  },
  {
    label: 'South Korea',
    stay: 2.1,
    food: 2.0,
    keywords: ['south korea', 'korea', 'seoul', 'busan', 'jeju', 'incheon'],
  },
  {
    label: 'UAE & Gulf',
    stay: 2.6,
    food: 2.3,
    keywords: ['dubai', 'abu dhabi', 'uae', 'united arab emirates', 'sharjah', 'doha', 'qatar'],
  },

  // Upper-mid cost regions
  {
    label: 'Hong Kong & Macau',
    stay: 2.5,
    food: 2.0,
    keywords: ['hong kong', 'kowloon', 'macau'],
  },
  {
    label: 'Mediterranean & Central Europe',
    stay: 2.0,
    food: 1.9,
    keywords: ['greece', 'athens', 'santorini', 'mykonos', 'crete', 'portugal', 'lisbon', 'porto', 'algarve', 'croatia', 'dubrovnik', 'split', 'zagreb', 'prague', 'czech', 'budapest', 'hungary', 'poland', 'krakow', 'warsaw'],
  },
  {
    label: 'Indian Ocean Islands',
    stay: 2.3,
    food: 2.0,
    keywords: ['mauritius', 'seychelles'],
  },
  {
    label: 'East Asia',
    stay: 1.7,
    food: 1.5,
    keywords: ['taiwan', 'taipei', 'china', 'shanghai', 'beijing', 'shenzhen', 'guangzhou', 'chengdu'],
  },
  {
    label: 'Middle East',
    stay: 1.8,
    food: 1.7,
    keywords: ['oman', 'muscat', 'saudi', 'riyadh', 'jeddah', 'jordan', 'petra', 'amman', 'israel', 'tel aviv', 'jerusalem'],
  },
  {
    label: 'Turkey',
    stay: 1.6,
    food: 1.6,
    keywords: ['turkey', 'turkiye', 'istanbul', 'cappadocia', 'antalya', 'izmir'],
  },

  // Mid-value international
  {
    label: 'Latin America',
    stay: 1.55,
    food: 1.45,
    keywords: ['mexico', 'cancun', 'tulum', 'mexico city', 'costa rica', 'brazil', 'rio', 'sao paulo', 'argentina', 'buenos aires', 'patagonia', 'peru', 'cusco', 'lima', 'chile', 'santiago', 'colombia', 'bogota', 'medellin'],
  },
  {
    label: 'Thailand',
    stay: 1.45,
    food: 1.25,
    keywords: ['thailand', 'bangkok', 'phuket', 'krabi', 'chiang mai', 'koh samui', 'pattaya', 'ayutthaya'],
  },
  {
    label: 'Africa',
    stay: 1.4,
    food: 1.25,
    keywords: ['kenya', 'nairobi', 'mombasa', 'tanzania', 'zanzibar', 'serengeti', 'south africa', 'cape town', 'johannesburg', 'morocco', 'marrakech', 'casablanca', 'egypt', 'cairo', 'luxor'],
  },
  {
    label: 'Indonesia & Bali',
    stay: 1.35,
    food: 1.2,
    keywords: ['indonesia', 'bali', 'ubud', 'seminyak', 'canggu', 'kuta', 'jakarta', 'lombok', 'yogyakarta'],
  },
  {
    label: 'Malaysia',
    stay: 1.35,
    food: 1.2,
    keywords: ['malaysia', 'kuala lumpur', 'penang', 'langkawi', 'malacca', 'johor'],
  },
  {
    label: 'Mainland SE Asia',
    stay: 1.15,
    food: 1.05,
    keywords: ['vietnam', 'hanoi', 'ho chi minh', 'saigon', 'da nang', 'hoi an', 'phu quoc', 'halong', 'cambodia', 'siem reap', 'phnom penh', 'laos', 'luang prabang', 'philippines', 'manila', 'boracay', 'cebu', 'palawan'],
  },
  {
    label: 'Sri Lanka',
    stay: 1.2,
    food: 1.05,
    keywords: ['sri lanka', 'colombo', 'kandy', 'galle', 'ella', 'nuwara eliya'],
  },
  {
    label: 'Himalayan Neighbors',
    stay: 1.05,
    food: 0.95,
    keywords: ['nepal', 'kathmandu', 'pokhara', 'everest', 'annapurna', 'bhutan', 'paro', 'thimphu'],
  },

  // India regional tiers
  {
    label: 'Indian Islands',
    stay: 1.4,
    food: 1.3,
    keywords: ['andaman', 'port blair', 'havelock', 'neil island', 'lakshadweep'],
  },
  {
    label: 'Goa Coastal Hub',
    stay: 1.35,
    food: 1.25,
    keywords: ['goa', 'panaji', 'baga', 'calangute', 'anjuna', 'candolim', 'palolem', 'margao'],
  },
  {
    label: 'High-Altitude Himalayas',
    stay: 1.15,
    food: 1.15,
    keywords: ['leh', 'ladakh', 'pangong', 'nubra', 'spiti', 'kaza', 'keylong'],
  },
  {
    label: 'Indian Metro Hub',
    stay: 1.2,
    food: 1.15,
    keywords: ['mumbai', 'bombay', 'bengaluru', 'bangalore', 'new delhi', 'delhi', 'gurugram', 'gurgaon', 'noida', 'hyderabad', 'chennai', 'pune', 'kolkata'],
  },
  {
    label: 'Indian Leisure & Heritage Hub',
    stay: 1.12,
    food: 1.05,
    keywords: ['udaipur', 'shimla', 'manali', 'mussoorie', 'nainital', 'coorg', 'kodagu', 'munnar', 'alleppey', 'alappuzha', 'kumarakom', 'darjeeling', 'gangtok', 'ooty', 'mahabaleshwar', 'lonavala', 'jaisalmer', 'mount abu', 'ranthambore'],
  },
  {
    label: 'India Standard Circuit',
    stay: 1.0,
    food: 1.0,
    keywords: ['jaipur', 'jodhpur', 'bikaner', 'pushkar', 'agra', 'varanasi', 'rishikesh', 'haridwar', 'amritsar', 'kochi', 'cochin', 'pondicherry', 'puducherry', 'mysore', 'mysuru', 'hampi', 'khajuraho', 'bhopal', 'indore', 'chandigarh', 'lucknow', 'ahmedabad', 'surat', 'nagpur', 'india'],
  },
];

const CURRENCY_FALLBACK_MULTIPLIERS: Record<string, { label: string; stay: number; food: number }> = {
  CHF: { label: 'Swiss Franc Region', stay: 3.9, food: 4.1 },
  NOK: { label: 'Nordic Region', stay: 3.4, food: 3.7 },
  SEK: { label: 'Nordic Region', stay: 2.9, food: 3.1 },
  DKK: { label: 'Nordic Region', stay: 3.0, food: 3.1 },
  USD: { label: 'USD Benchmark Region', stay: 3.0, food: 2.9 },
  GBP: { label: 'UK Benchmark Region', stay: 2.9, food: 2.7 },
  EUR: { label: 'Eurozone Benchmark', stay: 2.6, food: 2.5 },
  CAD: { label: 'Canada Benchmark', stay: 2.8, food: 2.7 },
  AUD: { label: 'Australia Benchmark', stay: 2.7, food: 2.8 },
  NZD: { label: 'New Zealand Benchmark', stay: 2.6, food: 2.7 },
  SGD: { label: 'Singapore Region', stay: 3.1, food: 2.3 },
  AED: { label: 'Gulf Benchmark', stay: 2.6, food: 2.3 },
  QAR: { label: 'Gulf Benchmark', stay: 2.5, food: 2.2 },
  SAR: { label: 'Middle East Benchmark', stay: 1.9, food: 1.8 },
  KWD: { label: 'Gulf Benchmark', stay: 2.2, food: 2.0 },
  OMR: { label: 'Middle East Benchmark', stay: 1.8, food: 1.7 },
  ILS: { label: 'Middle East Benchmark', stay: 2.5, food: 2.4 },
  JPY: { label: 'Japan Benchmark', stay: 2.5, food: 2.2 },
  KRW: { label: 'South Korea Benchmark', stay: 2.1, food: 2.0 },
  HKD: { label: 'Hong Kong Benchmark', stay: 2.5, food: 2.0 },
  CNY: { label: 'China Benchmark', stay: 1.7, food: 1.5 },
  THB: { label: 'Thailand Benchmark', stay: 1.45, food: 1.25 },
  MYR: { label: 'Malaysia Benchmark', stay: 1.35, food: 1.2 },
  IDR: { label: 'Indonesia Benchmark', stay: 1.35, food: 1.2 },
  PHP: { label: 'Philippines Benchmark', stay: 1.2, food: 1.1 },
  VND: { label: 'Vietnam Benchmark', stay: 1.15, food: 1.05 },
  BRL: { label: 'Latin America Benchmark', stay: 1.55, food: 1.45 },
  MXN: { label: 'Mexico Benchmark', stay: 1.55, food: 1.45 },
  ZAR: { label: 'South Africa Benchmark', stay: 1.45, food: 1.3 },
  TRY: { label: 'Turkey Benchmark', stay: 1.6, food: 1.6 },
  EGP: { label: 'Egypt Benchmark', stay: 1.25, food: 1.15 },
  KES: { label: 'East Africa Benchmark', stay: 1.4, food: 1.25 },
  PLN: { label: 'Central Europe Benchmark', stay: 1.8, food: 1.7 },
  CZK: { label: 'Central Europe Benchmark', stay: 1.9, food: 1.8 },
  HUF: { label: 'Central Europe Benchmark', stay: 1.85, food: 1.75 },
  INR: { label: 'India Standard Circuit', stay: 1.0, food: 1.0 },
  NPR: { label: 'Nepal Benchmark', stay: 1.05, food: 0.95 },
  LKR: { label: 'Sri Lanka Benchmark', stay: 1.2, food: 1.05 },
  BDT: { label: 'South Asia Benchmark', stay: 0.95, food: 0.95 },
};

const TRAVEL_MODE_BENCHMARK_FACTORS: Record<TravelMode, { stay: number; food: number }> = {
  flight: { stay: 1.12, food: 1.14 },
  cab: { stay: 1.04, food: 1.04 },
  car: { stay: 1.0, food: 1.0 },
  train: { stay: 0.96, food: 0.94 },
  bus: { stay: 0.9, food: 0.9 },
  bike: { stay: 0.9, food: 0.9 },
  walking: { stay: 0.88, food: 0.88 },
};

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchRegionRule(placeText: string): RegionBenchmarkRule | null {
  const normalized = (placeText || '').trim().toLowerCase();
  if (!normalized) return null;
  for (const rule of REGION_BENCHMARK_RULES) {
    for (const kw of rule.keywords) {
      const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(kw)}(?:$|[^a-z0-9])`, 'i');
      if (pattern.test(normalized)) {
        return rule;
      }
    }
  }
  return null;
}

export function resolveUpfrontBenchmarkProfile(params: {
  origin?: string;
  destination?: string;
  stops?: TripStop[];
  baseCurrency: string;
  customRatesPerUSD?: Record<string, number>;
}): UpfrontBenchmarkProfile {
  const { origin = '', destination = '', stops = [], baseCurrency, customRatesPerUSD } = params;

  const sortedStops = [...stops].sort((a, b) => a.order - b.order);
  const currencyFallback =
    CURRENCY_FALLBACK_MULTIPLIERS[(baseCurrency || 'INR').toUpperCase()] ?? {
      label: 'Global Baseline',
      stay: 1.5,
      food: 1.4,
    };

  const tripLevelFallback =
    matchRegionRule(destination) ??
    matchRegionRule(origin) ?? {
      label: currencyFallback.label,
      stay: currencyFallback.stay,
      food: currencyFallback.food,
    };

  // 1. Place & Path weighting across route stops (or origin/destination when stops are empty)
  let stayPlaceSum = 0;
  let foodPlaceSum = 0;
  let totalPlaceWeight = 0;
  const matchedLabels: string[] = [];
  const pathStopNames: string[] = [];

  const substantiveStops = sortedStops.filter((s) => s.stopType !== 'washroom');
  const activeStops = substantiveStops.length > 0 ? substantiveStops : sortedStops;

  if (activeStops.length > 0) {
    for (const stop of activeStops) {
      const text = `${stop.location} ${stop.name}`;
      const matched = matchRegionRule(text) ?? tripLevelFallback;
      const weight = Math.max(60, stop.stayDurationMinutes || 180);
      stayPlaceSum += matched.stay * weight;
      foodPlaceSum += matched.food * weight;
      totalPlaceWeight += weight;

      if (!matchedLabels.includes(matched.label)) {
        matchedLabels.push(matched.label);
      }
      const shortPlace = (stop.location || stop.name).split(',')[0].trim();
      if (shortPlace && !pathStopNames.includes(shortPlace)) {
        pathStopNames.push(shortPlace);
      }
    }
  } else {
    const endpoints = [origin, destination].filter((v) => v.trim().length > 0);
    if (endpoints.length > 0) {
      endpoints.forEach((place, idx) => {
        const matched = matchRegionRule(place) ?? tripLevelFallback;
        // Weight destination 2x origin for stay & daily spend
        const weight = idx === endpoints.length - 1 ? 2 : 1;
        stayPlaceSum += matched.stay * weight;
        foodPlaceSum += matched.food * weight;
        totalPlaceWeight += weight;
        if (!matchedLabels.includes(matched.label)) {
          matchedLabels.push(matched.label);
        }
        const shortPlace = place.split(',')[0].trim();
        if (shortPlace && !pathStopNames.includes(shortPlace)) {
          pathStopNames.push(shortPlace);
        }
      });
    }
  }

  const basePlaceStay = totalPlaceWeight > 0 ? stayPlaceSum / totalPlaceWeight : tripLevelFallback.stay;
  const basePlaceFood = totalPlaceWeight > 0 ? foodPlaceSum / totalPlaceWeight : tripLevelFallback.food;

  // Path dining-stop adjustment (if itinerary schedules dedicated restaurant halts)
  const restaurantStopsCount = sortedStops.filter((s) => s.stopType === 'restaurant').length;
  const diningPathBoost = restaurantStopsCount > 0 ? Math.min(1.08, 1 + restaurantStopsCount * 0.025) : 1.0;

  // 2. Travel Mode weighting across transit legs (stops after origin, or all stops if 1)
  const legStops = sortedStops.length > 1 ? sortedStops.slice(1) : sortedStops;
  let modeStaySum = 0;
  let modeFoodSum = 0;
  const seenModes: TravelMode[] = [];

  if (legStops.length > 0) {
    for (const stop of legStops) {
      const factor = TRAVEL_MODE_BENCHMARK_FACTORS[stop.travelMode] ?? TRAVEL_MODE_BENCHMARK_FACTORS.car;
      modeStaySum += factor.stay;
      modeFoodSum += factor.food;
      if (!seenModes.includes(stop.travelMode)) {
        seenModes.push(stop.travelMode);
      }
    }
  }

  const modeStayFactor = legStops.length > 0 ? modeStaySum / legStops.length : 1.0;
  const modeFoodFactor = legStops.length > 0 ? modeFoodSum / legStops.length : 1.0;

  const stayMultiplier = Math.round(basePlaceStay * modeStayFactor * 1000) / 1000;
  const foodMultiplier = Math.round(basePlaceFood * modeFoodFactor * diningPathBoost * 1000) / 1000;

  const stayRatesPerNightBase: Record<LuxuryTier, number> = {
    budget: convertCurrency(STAY_PER_NIGHT_INR.budget * stayMultiplier, 'INR', baseCurrency, customRatesPerUSD),
    standard: convertCurrency(STAY_PER_NIGHT_INR.standard * stayMultiplier, 'INR', baseCurrency, customRatesPerUSD),
    luxury: convertCurrency(STAY_PER_NIGHT_INR.luxury * stayMultiplier, 'INR', baseCurrency, customRatesPerUSD),
  };

  const foodRatesPerDayBase: Record<FoodPreference, number> = {
    veg: convertCurrency(FOOD_PER_DAY_INR.veg * foodMultiplier, 'INR', baseCurrency, customRatesPerUSD),
    'non-veg': convertCurrency(FOOD_PER_DAY_INR['non-veg'] * foodMultiplier, 'INR', baseCurrency, customRatesPerUSD),
    vegan: convertCurrency(FOOD_PER_DAY_INR.vegan * foodMultiplier, 'INR', baseCurrency, customRatesPerUSD),
    jain: convertCurrency(FOOD_PER_DAY_INR.jain * foodMultiplier, 'INR', baseCurrency, customRatesPerUSD),
  };

  const regionLabel =
    matchedLabels.length > 0
      ? matchedLabels.slice(0, 3).join(' · ')
      : tripLevelFallback.label;

  const pathSummary =
    pathStopNames.length > 0
      ? pathStopNames.length <= 4
        ? pathStopNames.join(' → ')
        : `${pathStopNames[0]} → ${pathStopNames.length - 2} stops → ${pathStopNames[pathStopNames.length - 1]}`
      : `${origin || 'Origin'} → ${destination || 'Destination'}`;

  const modeLabel =
    seenModes.length > 0
      ? seenModes.slice(0, 3).map((m) => TRAVEL_MODE_LABELS[m]).join(' + ')
      : 'Standard Road Baseline';

  return {
    regionLabel,
    pathSummary,
    modeLabel,
    stayMultiplier,
    foodMultiplier,
    stayRatesPerNightBase,
    foodRatesPerDayBase,
  };
}

function parseUtcDateOnly(iso: string): number | null {
  const datePart = (iso || '').slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (match) {
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return null;
  const d = new Date(parsed);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export function calculateTripNights(startDate: string, endDate: string): number {
  const start = parseUtcDateOnly(startDate);
  const end = parseUtcDateOnly(endDate);
  if (start === null || end === null || end <= start) return 1;
  return Math.max(1, Math.round((end - start) / 86400000));
}

export function calculateMemberStayAndFoodWindow(
  tripStartDate: string,
  tripEndDate: string,
  member: Pick<TripMember, 'joinedAt' | 'leftAt' | 'isActive'>
): { nights: number; days: number } {
  const tripStartMs = parseUtcDateOnly(tripStartDate);
  const tripEndMs = parseUtcDateOnly(tripEndDate);

  if (tripStartMs === null || tripEndMs === null || tripEndMs < tripStartMs) {
    const fallbackNights = calculateTripNights(tripStartDate, tripEndDate);
    return { nights: fallbackNights, days: fallbackNights + 1 };
  }

  const joinMs = member.joinedAt ? parseUtcDateOnly(member.joinedAt) : null;
  const leftMs = !member.isActive && member.leftAt ? parseUtcDateOnly(member.leftAt) : null;

  const effectiveStartMs = joinMs !== null ? Math.max(tripStartMs, joinMs) : tripStartMs;
  const effectiveEndMs = leftMs !== null ? Math.min(tripEndMs, leftMs) : tripEndMs;

  if (effectiveEndMs < effectiveStartMs) {
    return { nights: 0, days: 0 };
  }

  const nights = Math.max(0, Math.round((effectiveEndMs - effectiveStartMs) / 86400000));
  const days = nights + 1;
  return { nights, days };
}

export function estimateUpfrontBills(params: {
  members: TripMember[];
  startDate: string;
  endDate: string;
  baseCurrency: string;
  origin?: string;
  destination?: string;
  stops?: TripStop[];
  customRatesPerUSD?: Record<string, number>;
}): {
  nights: number;
  days: number;
  benchmark: UpfrontBenchmarkProfile;
  memberEstimates: EstimatedMemberBill[];
  groupTotalEstimated: number;
} {
  const {
    members,
    startDate,
    endDate,
    baseCurrency,
    origin,
    destination,
    stops,
    customRatesPerUSD,
  } = params;

  const nights = calculateTripNights(startDate, endDate);
  const days = nights + 1;

  const benchmark = resolveUpfrontBenchmarkProfile({
    origin,
    destination,
    stops,
    baseCurrency,
    customRatesPerUSD,
  });

  const allMemberWindows = members.map((member) => ({
    member,
    window: calculateMemberStayAndFoodWindow(startDate, endDate, member),
  }));

  const participatingWindows = allMemberWindows.filter(
    ({ member, window }) => member.isActive || (Boolean(member.leftAt) && window.days > 0)
  );
  const memberWindows =
    participatingWindows.length > 0 ? participatingWindows : allMemberWindows;

  const memberEstimates: EstimatedMemberBill[] = memberWindows.map(({ member, window }) => {
    const stayRatePerNight = benchmark.stayRatesPerNightBase[member.luxuryTier];
    const foodRatePerDay = benchmark.foodRatesPerDayBase[member.foodPreference];

    const stayCost = roundCurrency(stayRatePerNight * window.nights, baseCurrency);
    const foodCost = roundCurrency(foodRatePerDay * window.days, baseCurrency);
    const extraCost = roundCurrency(Math.max(0, member.extraCost || 0), baseCurrency);
    const totalEstimated = roundCurrency(
      stayCost + foodCost + extraCost,
      baseCurrency
    );

    return {
      memberId: member.id,
      memberName: member.name,
      luxuryTier: member.luxuryTier,
      foodPreference: member.foodPreference,
      nights: window.nights,
      days: window.days,
      stayRatePerNight,
      foodRatePerDay,
      stayCost,
      foodCost,
      extraCost,
      totalEstimated,
    };
  });

  const groupTotalEstimated = roundCurrency(
    memberEstimates.reduce((acc, item) => acc + item.totalEstimated, 0),
    baseCurrency
  );

  return {
    nights,
    days,
    benchmark,
    memberEstimates,
    groupTotalEstimated,
  };
}

