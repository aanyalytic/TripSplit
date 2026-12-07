import { useEffect, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { Calendar, MapPin } from 'lucide-react';
import { TripVisualTarget } from '../lib/destinationVisuals';

interface LivePlacePhoto {
  query: string;
  uri: string;
  placeName: string | null;
  formattedAddress: string | null;
  authorName: string | null;
  authorUri: string | null;
}

// Latch failed queries in memory for this session so transient/unsupported searches do not auto-retry
const failedPhotoQueries = new Set<string>();

function isQuotaErrorMessage(message: string): boolean {
  const upper = message.toUpperCase();
  return (
    upper.includes('429') ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('OVER_QUERY_LIMIT') ||
    upper.includes('QUOTA')
  );
}

function isBroadRegionOrCityPlace(place: google.maps.places.Place): boolean {
  const types = place.types ?? [];
  const hasSpecificLandmarkOrVenue = types.some((t) =>
    [
      'tourist_attraction',
      'point_of_interest',
      'landmark',
      'historical_landmark',
      'natural_feature',
      'park',
      'lodging',
      'restaurant',
      'establishment',
      'museum',
      'place_of_worship',
      'beach',
    ].includes(t)
  );
  if (hasSpecificLandmarkOrVenue) return false;

  return types.some((t) =>
    [
      'country',
      'administrative_area_level_1',
      'administrative_area_level_2',
      'locality',
      'colloquial_area',
    ].includes(t)
  );
}

function formatExactPlaceLocation(
  placeName: string | null,
  formattedAddress: string | null,
  fallbackLocation: string
): string {
  const name = (placeName || '').trim();
  const addr = (formattedAddress || '').trim();
  if (name && addr) {
    if (addr.toLowerCase().startsWith(name.toLowerCase())) {
      return addr;
    }
    return `${name}, ${addr}`;
  }
  return addr || name || fallbackLocation;
}

function normalizeAscii(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const IGNORED_QUERY_TOKENS = new Set([
  'famous',
  'tourist',
  'landmark',
  'attraction',
  'the',
  'and',
  'for',
  'near',
  'city',
  'town',
  'hotel',
  'stay',
  'stop',
  'point',
  'arrival',
  'departure',
]);

function extractGeoTokens(query: string): string[] {
  return Array.from(
    new Set(
      normalizeAscii(query)
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 3 && !IGNORED_QUERY_TOKENS.has(t))
    )
  );
}

function placeMatchesLocation(place: google.maps.places.Place, targetQuery: string): boolean {
  const tokens = extractGeoTokens(targetQuery);
  if (tokens.length === 0) return true;
  const hay = normalizeAscii(`${place.displayName || ''} ${place.formattedAddress || ''}`);
  const addr = normalizeAscii(place.formattedAddress || '');
  // Require the returned address/place to match at least one geographic token, and prioritize formattedAddress matches
  if (addr) {
    return tokens.some((tok) => addr.includes(tok));
  }
  return tokens.some((tok) => hay.includes(tok));
}

interface PlacesPhotoLoaderProps {
  searchQuery: string;
  fallbackLocationQuery: string;
  onResolved: (photo: LivePlacePhoto | null) => void;
}

function PlacesPhotoLoader({
  searchQuery,
  fallbackLocationQuery,
  onResolved,
}: PlacesPhotoLoaderProps) {
  const placesLib = useMapsLibrary('places');

  useEffect(() => {
    const cleanQuery = searchQuery.trim();
    if (!placesLib || !cleanQuery) {
      onResolved(null);
      return;
    }

    const cacheKey = cleanQuery.toLowerCase();
    if (failedPhotoQueries.has(cacheKey)) {
      onResolved(null);
      return;
    }

    let cancelled = false;

    const pickBestPlaceWithPhoto = (places: google.maps.places.Place[] | undefined) => {
      if (!places || places.length === 0) return null;
      const withPhotos = places.filter(
        (p) =>
          p.photos &&
          p.photos.length > 0 &&
          (placeMatchesLocation(p, cleanQuery) ||
            placeMatchesLocation(p, fallbackLocationQuery))
      );
      if (withPhotos.length === 0) return null;
      return withPhotos.find((p) => !isBroadRegionOrCityPlace(p)) ?? withPhotos[0];
    };

    const loadPlacePhoto = async () => {
      try {
        const primary = await placesLib.Place.searchByText({
          textQuery: cleanQuery,
          fields: ['displayName', 'formattedAddress', 'types', 'photos'],
          maxResultCount: 4,
        });

        if (cancelled) return;

        let chosenPlace = pickBestPlaceWithPhoto(primary.places);

        // If the query only returned a broad state/city (or no photo), try a specific landmark query
        if (
          (!chosenPlace || isBroadRegionOrCityPlace(chosenPlace)) &&
          !/landmark|attraction/i.test(cleanQuery)
        ) {
          const landmarkBase = fallbackLocationQuery.trim() || cleanQuery;
          const refined = await placesLib.Place.searchByText({
            textQuery: `${landmarkBase} famous tourist landmark`,
            fields: ['displayName', 'formattedAddress', 'types', 'photos'],
            maxResultCount: 4,
          });
          if (cancelled) return;
          const specificCandidate = pickBestPlaceWithPhoto(refined.places);
          if (specificCandidate) {
            chosenPlace = specificCandidate;
          }
        }

        const photo = chosenPlace?.photos?.[0];
        if (!chosenPlace || !photo) {
          onResolved(null);
          return;
        }

        const uri = photo.getURI({ maxWidth: 1000, maxHeight: 750 });
        const attr = photo.authorAttributions?.[0];
        onResolved({
          query: cleanQuery,
          uri,
          placeName: chosenPlace.displayName ?? null,
          formattedAddress: chosenPlace.formattedAddress ?? null,
          authorName: attr?.displayName ?? null,
          authorUri: attr?.uri ?? null,
        });
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        failedPhotoQueries.add(cacheKey);
        if (isQuotaErrorMessage(msg)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onResolved(null);
      }
    };

    void loadPlacePhoto();

    return () => {
      cancelled = true;
    };
  }, [placesLib, searchQuery, fallbackLocationQuery, onResolved]);

  return null;
}

interface DestinationCorridorVisualProps {
  visualTarget: TripVisualTarget;
  routeCorridorText: string;
  hasMapsApiKey: boolean;
}

export function DestinationCorridorVisual({
  visualTarget,
  routeCorridorText,
  hasMapsApiKey,
}: DestinationCorridorVisualProps) {
  const [livePhoto, setLivePhoto] = useState<LivePlacePhoto | null>(null);
  const [liveImgFailed, setLiveImgFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  // Reset image error state whenever the target destination/day shifts
  useEffect(() => {
    setLiveImgFailed(false);
    setFallbackFailed(false);
  }, [visualTarget.searchQuery, visualTarget.fallbackImageUrl]);

  const activeLivePhoto =
    livePhoto &&
    livePhoto.query.toLowerCase() === visualTarget.searchQuery.trim().toLowerCase() &&
    !liveImgFailed
      ? livePhoto
      : null;

  const displayedSrc = activeLivePhoto ? activeLivePhoto.uri : visualTarget.fallbackImageUrl;
  const usingLivePlacesPhoto = Boolean(activeLivePhoto);

  const exactPhotoLocation = activeLivePhoto
    ? formatExactPlaceLocation(
        activeLivePhoto.placeName,
        activeLivePhoto.formattedAddress,
        visualTarget.exactLocation
      )
    : visualTarget.fallbackSceneLocation;

  const displayTitle = activeLivePhoto?.placeName || visualTarget.headline;

  return (
    <div className="lg:col-span-5 relative min-h-[250px] lg:min-h-full bg-slate-900 overflow-hidden">
      {hasMapsApiKey && (
        <PlacesPhotoLoader
          searchQuery={visualTarget.searchQuery}
          fallbackLocationQuery={visualTarget.exactLocation}
          onResolved={setLivePhoto}
        />
      )}

      {!fallbackFailed || usingLivePlacesPhoto ? (
        <img
          key={displayedSrc}
          src={displayedSrc}
          alt={`Photo of ${exactPhotoLocation}`}
          onError={() => {
            if (usingLivePlacesPhoto) {
              setLiveImgFailed(true);
            } else {
              setFallbackFailed(true);
            }
          }}
          className="w-full h-full object-cover transition-opacity duration-300"
        />
      ) : (
        <div className="w-full h-full bg-gradient-to-br from-slate-900 via-teal-950 to-slate-800" />
      )}

      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/40 to-slate-950/15 pointer-events-none" />

      {usingLivePlacesPhoto && activeLivePhoto?.authorName && (
        <div className="absolute top-3 right-3 bg-slate-950/65 backdrop-blur-[2px] px-2 py-0.5 rounded text-[10px] text-slate-200 max-w-[65%] truncate">
          Photo:{' '}
          {activeLivePhoto.authorUri ? (
            <a
              href={activeLivePhoto.authorUri}
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-white"
            >
              {activeLivePhoto.authorName}
            </a>
          ) : (
            <span>{activeLivePhoto.authorName}</span>
          )}
        </div>
      )}

      <div className="absolute bottom-4 left-5 right-5 text-white space-y-1">
        <p className="text-[11px] font-medium text-teal-200 flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{visualTarget.eyebrow}</span>
        </p>
        <p className="text-base font-bold text-white truncate">
          {displayTitle}
        </p>
        <p
          className="text-xs text-slate-100 flex items-start gap-1.5 leading-snug"
          title={exactPhotoLocation}
        >
          <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-teal-300" />
          <span className="line-clamp-2">
            {usingLivePlacesPhoto ? 'Photo location: ' : 'Location: '}
            {exactPhotoLocation}
          </span>
        </p>
        <p className="text-[11px] text-slate-300 truncate pt-0.5">
          Route Corridor: {routeCorridorText}
        </p>
      </div>
    </div>
  );
}
