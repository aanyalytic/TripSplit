import { TripDateProgress } from './dateProgress';
import { Trip, TripStop } from '../types/trip';

export type VisualThemeKey = 'heritage' | 'mountain' | 'coastal' | 'city' | 'forest';

const THEME_FALLBACK_IMAGES: Record<VisualThemeKey, string> = {
  heritage: '/src/assets/images/rajasthan_heritage_route_1796624560183.jpg',
  mountain: '/src/assets/images/alpine_mountain_route_1796637758194.jpg',
  coastal: '/src/assets/images/coastal_ocean_escape_1796637760654.jpg',
  city: '/src/assets/images/modern_city_skyline_1796637759904.jpg',
  forest: '/src/assets/images/scenic_forest_drive_1796637759520.jpg',
};

const THEME_KEYWORDS: Array<{ theme: VisualThemeKey; keywords: string[] }> = [
  {
    theme: 'heritage',
    keywords: [
      'rajasthan',
      'jaipur',
      'udaipur',
      'pushkar',
      'jodhpur',
      'jaisalmer',
      'bikaner',
      'agra',
      'taj mahal',
      'varanasi',
      'hampi',
      'khajuraho',
      'fort',
      'palace',
      'temple',
      'heritage',
      'historic',
      'monument',
      'rome',
      'athens',
      'kyoto',
      'cairo',
      'petra',
      'istanbul',
      'marrakech',
      'prague',
      'vienna',
      'florence',
      'machu picchu',
      'angkor',
    ],
  },
  {
    theme: 'coastal',
    keywords: [
      'goa',
      'kerala',
      'alleppey',
      'kochi',
      'varkala',
      'gokarna',
      'pondicherry',
      'andaman',
      'lakshadweep',
      'bali',
      'phuket',
      'krabi',
      'maldives',
      'santorini',
      'amalfi',
      'nice',
      'cannes',
      'ibiza',
      'mallorca',
      'hawaii',
      'maui',
      'cancun',
      'miami',
      'bahamas',
      'fiji',
      'beach',
      'coast',
      'island',
      'ocean',
      'sea',
      'bay',
      'harbor',
      'harbour',
      'marina',
      'lagoon',
      'resort',
      'riviera',
    ],
  },
  {
    theme: 'mountain',
    keywords: [
      'manali',
      'shimla',
      'leh',
      'ladakh',
      'spiti',
      'kasol',
      'dharamshala',
      'mcleod',
      'srinagar',
      'gulmarg',
      'pahalgam',
      'darjeeling',
      'gangtok',
      'sikkim',
      'tawang',
      'kedarnath',
      'badrinath',
      'auli',
      'nepal',
      'kathmandu',
      'pokhara',
      'everest',
      'swiss',
      'switzerland',
      'zurich',
      'interlaken',
      'zermatt',
      'geneva',
      'chamonix',
      'alps',
      'dolomites',
      'innsbruck',
      'banff',
      'jasper',
      'aspen',
      'colorado',
      'patagonia',
      'queenstown',
      'mountain',
      'peak',
      'pass',
      'glacier',
      'snow',
      'summit',
      'himalaya',
      'trek',
    ],
  },
  {
    theme: 'forest',
    keywords: [
      'coorg',
      'munnar',
      'ooty',
      'wayanad',
      'chikmagalur',
      'kodaikanal',
      'rishikesh',
      'mussoorie',
      'nainital',
      'jim corbett',
      'ranthambore',
      'kaziranga',
      'meghalaya',
      'shillong',
      'cherrapunji',
      'yosemite',
      'yellowstone',
      'sequoia',
      'oregon',
      'vancouver',
      'scotland',
      'highlands',
      'black forest',
      'canyon',
      'forest',
      'woods',
      'valley',
      'national park',
      'wildlife',
      'safari',
      'waterfall',
      'tea estate',
      'lake',
      'hill station',
      'nature',
    ],
  },
  {
    theme: 'city',
    keywords: [
      'delhi',
      'new delhi',
      'mumbai',
      'bangalore',
      'bengaluru',
      'hyderabad',
      'chennai',
      'kolkata',
      'pune',
      'ahmedabad',
      'london',
      'paris',
      'new york',
      'manhattan',
      'brooklyn',
      'tokyo',
      'osaka',
      'seoul',
      'singapore',
      'dubai',
      'abu dhabi',
      'doha',
      'bangkok',
      'kuala lumpur',
      'hong kong',
      'sydney',
      'melbourne',
      'toronto',
      'chicago',
      'san francisco',
      'los angeles',
      'seattle',
      'boston',
      'amsterdam',
      'berlin',
      'madrid',
      'barcelona',
      'lisbon',
      'milan',
      'downtown',
      'airport',
      'metro',
      'city',
    ],
  },
];

const STOP_PRIORITY: Record<TripStop['stopType'], number> = {
  sightseeing: 6,
  destination: 5,
  hotel: 4,
  restaurant: 3,
  custom: 2,
  origin: 1,
  washroom: 0,
};

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function selectFallbackImageForLocation(
  text: string,
  stopType?: TripStop['stopType']
): { theme: VisualThemeKey; imageUrl: string } {
  const normalized = text.toLowerCase();

  for (const entry of THEME_KEYWORDS) {
    if (entry.keywords.some((kw) => normalized.includes(kw))) {
      return {
        theme: entry.theme,
        imageUrl: THEME_FALLBACK_IMAGES[entry.theme],
      };
    }
  }

  if (stopType === 'sightseeing') {
    return { theme: 'heritage', imageUrl: THEME_FALLBACK_IMAGES.heritage };
  }
  if (stopType === 'hotel' || stopType === 'restaurant') {
    return { theme: 'city', imageUrl: THEME_FALLBACK_IMAGES.city };
  }

  const orderedThemes: VisualThemeKey[] = ['mountain', 'coastal', 'city', 'forest', 'heritage'];
  const fallbackTheme = orderedThemes[hashString(normalized || 'tripsplit') % orderedThemes.length];
  return {
    theme: fallbackTheme,
    imageUrl: THEME_FALLBACK_IMAGES[fallbackTheme],
  };
}

export interface TripVisualTarget {
  /** Short badge line describing why this photo is shown (updates as days progress) */
  eyebrow: string;
  /** Human-readable place / stop heading shown over the photo */
  headline: string;
  /** Exact full location string for the featured stop or trip destination */
  exactLocation: string;
  /** Exact scene description when displaying curated local artwork */
  fallbackSceneLocation: string;
  /** Clean geographic search query sent to Google Places Text Search when API key is available */
  searchQuery: string;
  /** Curated local travel photograph matching the destination/stop archetype */
  fallbackImageUrl: string;
  /** Short alt description for accessibility */
  altText: string;
  /** Focused stop if an individual stop is driving the photo */
  focusedStopId: string | null;
}

function formatStopLocationShort(location: string, fallbackName: string): string {
  const trimmed = (location || '').trim();
  if (!trimmed) return fallbackName;
  const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]}, ${parts[1]}`;
  }
  return parts[0] || fallbackName;
}

function stripGenericStopPrefixSuffix(name: string, location: string): string {
  const cleaned = name
    .replace(/\b(departure point|departure|arrival|stay|halt|stop)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (cleaned.toLowerCase() === location.toLowerCase()) return '';
  return cleaned;
}

function buildPlaceSearchQuery(stop: TripStop | null, trip: Trip): string {
  if (!stop) {
    return `${trip.destination} famous landmark`;
  }
  const loc = (stop.location || '').trim();
  const cleanName = stripGenericStopPrefixSuffix(stop.name || '', loc);

  if (cleanName && loc) {
    if (loc.toLowerCase().includes(cleanName.toLowerCase())) {
      return loc;
    }
    return `${cleanName}, ${loc}`;
  }
  if (loc) {
    return loc;
  }
  if (cleanName) {
    return `${cleanName}, ${trip.destination}`;
  }
  return trip.destination;
}

export function resolveTripVisualTarget(
  trip: Trip,
  stops: TripStop[],
  dateProgress: TripDateProgress
): TripVisualTarget {
  const sortedStops = [...stops].sort((a, b) => a.order - b.order);
  // Never feature washroom breaks or the traveler's home departure ('origin') as the trip destination visual
  const scenicStops = sortedStops.filter(
    (s) => s.stopType !== 'washroom' && s.stopType !== 'origin'
  );

  let chosenStop: TripStop | null = null;
  let eyebrow = 'Destination Preview';

  if (dateProgress.phase === 'active') {
    const todayKey = dateProgress.todayDateKey;
    const liveStop =
      dateProgress.activeStop &&
      dateProgress.activeStop.stopType !== 'washroom' &&
      dateProgress.activeStop.stopType !== 'origin'
        ? dateProgress.activeStop
        : null;
    const upcomingNonOriginStop =
      dateProgress.nextStop &&
      dateProgress.nextStop.stopType !== 'washroom' &&
      dateProgress.nextStop.stopType !== 'origin'
        ? dateProgress.nextStop
        : null;

    if (liveStop) {
      chosenStop = liveStop;
      eyebrow = `Day ${dateProgress.currentDay} of ${dateProgress.totalDays} · Live Stop`;
    } else {
      const todaysStops = scenicStops
        .filter((s) => {
          const arrDay = (s.arrivalTime || '').slice(0, 10);
          const depDay = (s.departureTime || '').slice(0, 10);
          return arrDay && depDay && arrDay <= todayKey && depDay >= todayKey;
        })
        .sort((a, b) => STOP_PRIORITY[b.stopType] - STOP_PRIORITY[a.stopType]);

      if (todaysStops.length > 0) {
        chosenStop = todaysStops[0];
        eyebrow = `Day ${dateProgress.currentDay} of ${dateProgress.totalDays} · Today's Highlight`;
      } else if (upcomingNonOriginStop) {
        chosenStop = upcomingNonOriginStop;
        eyebrow = `Day ${dateProgress.currentDay} of ${dateProgress.totalDays} · Destination`;
      } else if (scenicStops.length > 0) {
        const ratio =
          dateProgress.totalDays > 1
            ? (dateProgress.currentDay - 1) / (dateProgress.totalDays - 1)
            : 1;
        const idx = Math.min(
          scenicStops.length - 1,
          Math.max(0, Math.round(ratio * (scenicStops.length - 1)))
        );
        chosenStop = scenicStops[idx];
        eyebrow = `Day ${dateProgress.currentDay} of ${dateProgress.totalDays} · En Route`;
      } else {
        chosenStop = null;
        eyebrow = `Day ${dateProgress.currentDay} of ${dateProgress.totalDays} · Destination`;
      }
    }
  } else if (dateProgress.phase === 'upcoming') {
    const destStop =
      [...scenicStops].reverse().find((s) => s.stopType === 'destination') ??
      scenicStops.find((s) => s.stopType === 'sightseeing') ??
      scenicStops[scenicStops.length - 1] ??
      null;
    chosenStop = destStop;
    eyebrow =
      dateProgress.daysUntilStart > 0
        ? `Starts in ${dateProgress.daysUntilStart} ${dateProgress.daysUntilStart === 1 ? 'day' : 'days'} · Destination`
        : 'Upcoming Destination';
  } else {
    const finalStop =
      [...scenicStops].reverse().find((s) => s.stopType === 'destination') ??
      scenicStops[scenicStops.length - 1] ??
      null;
    chosenStop = finalStop;
    eyebrow = 'Completed Journey · Final Destination';
  }

  const searchQuery = buildPlaceSearchQuery(chosenStop, trip);
  const themeMatchText = chosenStop
    ? `${chosenStop.name} ${chosenStop.location} ${trip.destination} ${trip.name}`
    : `${trip.destination} ${trip.name} ${trip.origin}`;
  const { theme, imageUrl } = selectFallbackImageForLocation(themeMatchText, chosenStop?.stopType);

  const headline = chosenStop
    ? chosenStop.stopType === 'sightseeing'
      ? chosenStop.name
      : formatStopLocationShort(chosenStop.location, chosenStop.name)
    : trip.destination;

  const cleanStopName = chosenStop
    ? stripGenericStopPrefixSuffix(chosenStop.name || '', chosenStop.location || '')
    : '';
  const baseLocation =
    (chosenStop?.location || '').trim() ||
    (chosenStop?.name || '').trim() ||
    trip.destination;

  const exactLocation =
    cleanStopName && !baseLocation.toLowerCase().includes(cleanStopName.toLowerCase())
      ? `${cleanStopName}, ${baseLocation}`
      : baseLocation;

  const isRajasthanThemed =
    theme === 'heritage' &&
    /rajasthan|udaipur|jaipur|pushkar|jodhpur|jaisalmer|amber/i.test(themeMatchText);

  const fallbackSceneLocation = isRajasthanThemed
    ? 'Taj Lake Palace, Lake Pichola, Udaipur, Rajasthan 313001, India'
    : exactLocation;

  return {
    eyebrow,
    headline,
    exactLocation,
    fallbackSceneLocation,
    searchQuery,
    fallbackImageUrl: imageUrl,
    altText: `Scenic destination view of ${exactLocation}`,
    focusedStopId: chosenStop?.id ?? null,
  };
}
