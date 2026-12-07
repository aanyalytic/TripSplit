import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';

interface LocationAutocompleteInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onPlacePicked?: (place: { name: string; formattedAddress: string }) => void;
  hasMapsApiKey?: boolean;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function LocationAutocompleteInput({
  id,
  value,
  onChange,
  onPlacePicked,
  hasMapsApiKey = true,
  placeholder = 'Search city, landmark, hotel, or address worldwide...',
  maxLength = 160,
  disabled = false,
  required = true,
  className = 'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg',
  ariaLabel,
}: LocationAutocompleteInputProps) {
  if (!hasMapsApiKey) {
    return (
      <input
        id={id}
        type="text"
        required={required}
        disabled={disabled}
        maxLength={maxLength}
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={className}
      />
    );
  }

  return (
    <PlacesAutocompleteField
      id={id}
      value={value}
      onChange={onChange}
      onPlacePicked={onPlacePicked}
      placeholder={placeholder}
      maxLength={maxLength}
      disabled={disabled}
      required={required}
      className={className}
      ariaLabel={ariaLabel}
    />
  );
}

function PlacesAutocompleteField({
  id,
  value,
  onChange,
  onPlacePicked,
  placeholder,
  maxLength,
  disabled,
  required,
  className,
  ariaLabel,
}: Omit<LocationAutocompleteInputProps, 'hasMapsApiKey'>) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selecting, setSelecting] = useState(false);

  const { suggestions, isLoading, error, retry, resetSession, selectSuggestion } =
    useAutocompleteSuggestions(searchQuery);

  const handleSelect = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    setSelecting(true);
    try {
      const picked = await selectSuggestion(suggestion);
      setSearchQuery('');
      resetSession();
      if (picked) {
        const resolved = picked.formattedAddress || picked.name;
        onChange(resolved);
        onPlacePicked?.({
          name: picked.name,
          formattedAddress: picked.formattedAddress,
        });
      }
    } finally {
      setSelecting(false);
    }
  };

  const showDropdown =
    !disabled &&
    searchQuery.trim().length >= 2 &&
    (isLoading || Boolean(error) || suggestions.length > 0);

  return (
    <div className="relative flex-1 min-w-0">
      <input
        id={id}
        type="text"
        required={required}
        disabled={disabled}
        maxLength={maxLength}
        autoComplete="off"
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          const next = e.target.value;
          onChange(next);
          setSearchQuery(next);
        }}
        className={className}
      />

      {showDropdown && (
        <div className="absolute left-0 right-0 mt-1 z-30 bg-white border border-slate-200 rounded-lg shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-100">
          {(isLoading || selecting) && (
            <div className="px-3 py-2.5 text-xs text-slate-500">
              {selecting ? 'Loading place details...' : 'Searching places...'}
            </div>
          )}

          {error && (
            <div className="px-3 py-2.5 text-xs text-amber-900 bg-amber-50 flex items-center justify-between gap-2">
              <span className="truncate">{error}</span>
              <button
                type="button"
                onClick={retry}
                className="font-semibold text-teal-800 hover:underline shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {!isLoading &&
            !error &&
            suggestions.map((suggestion, idx) => {
              const prediction = suggestion.placePrediction;
              if (!prediction) return null;
              const mainText = prediction.mainText?.text || prediction.text.text;
              const secondaryText = prediction.secondaryText?.text || '';
              return (
                <button
                  key={prediction.placeId || idx}
                  type="button"
                  onClick={() => void handleSelect(suggestion)}
                  className="w-full text-left px-3 py-2.5 hover:bg-slate-50 transition-colors flex items-start gap-2"
                >
                  <MapPin className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 truncate">{mainText}</p>
                    {secondaryText && (
                      <p className="text-[11px] text-slate-500 truncate">{secondaryText}</p>
                    )}
                  </div>
                </button>
              );
            })}
        </div>
      )}
    </div>
  );
}
