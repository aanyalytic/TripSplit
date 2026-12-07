import { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';

export interface SelectedPlaceResult {
  name: string;
  formattedAddress: string;
  location?: { lat: number; lng: number };
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('Quota')
  );
}

export function useAutocompleteSuggestions(inputString: string) {
  const placesLib = useMapsLibrary('places');

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const trimmed = inputString.trim();

  useEffect(() => {
    if (!placesLib) return;

    if (trimmed.length < 2) {
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setError(null);
      setIsLoading(false);
      return;
    }

    const requestKey = `${trimmed}::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setIsLoading(true);
      setError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(res?.suggestions ?? []);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setIsLoading(false);
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setError(err instanceof Error ? err.message : 'Unable to fetch place suggestions.');
          console.error('Autocomplete request failed:', err);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === requestKey) {
          lastFetchedKeyRef.current = null;
        }
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, retryCount]);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    lastFetchedKeyRef.current = null;
    setError(null);
    setSuggestions([]);
    setIsLoading(false);
  }, []);

  const retry = useCallback(() => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setRetryCount((c) => c + 1);
  }, []);

  const selectSuggestion = useCallback(
    async (
      suggestion: google.maps.places.AutocompleteSuggestion
    ): Promise<SelectedPlaceResult | null> => {
      if (!placesLib || !suggestion.placePrediction) return null;
      const place = suggestion.placePrediction.toPlace();
      try {
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location'],
        });
        const result: SelectedPlaceResult = {
          name: place.displayName || suggestion.placePrediction.mainText?.text || '',
          formattedAddress:
            place.formattedAddress || suggestion.placePrediction.text.text || '',
          location: place.location
            ? { lat: place.location.lat(), lng: place.location.lng() }
            : undefined,
        };
        resetSession();
        return result;
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Place detail fetch halted:', err);
        return {
          name: suggestion.placePrediction.mainText?.text || '',
          formattedAddress: suggestion.placePrediction.text.text || '',
        };
      }
    },
    [placesLib, resetSession]
  );

  return {
    suggestions,
    isLoading,
    error,
    retry,
    resetSession,
    selectSuggestion,
    isReady: Boolean(placesLib),
  };
}
