import { KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, MapPin } from 'lucide-react';
import { searchWorldLocations, WorldLocationOption } from '../services/locationService';

interface LocationAutocompleteInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onSelectLocation?: (option: WorldLocationOption) => void;
  onValidityChange?: (isValid: boolean) => void;
  requireVerifiedSelection?: boolean;
  initialVerifiedValue?: string;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  ariaLabel?: string;
  showValidationHint?: boolean;
}

export function LocationAutocompleteInput({
  id,
  value,
  onChange,
  onSelectLocation,
  onValidityChange,
  requireVerifiedSelection = true,
  initialVerifiedValue = '',
  placeholder = 'Type a real city, landmark, or address...',
  maxLength = 160,
  disabled = false,
  required = true,
  className = 'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input',
  ariaLabel,
  showValidationHint = true,
}: LocationAutocompleteInputProps) {
  const [options, setOptions] = useState<WorldLocationOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [retryTick, setRetryTick] = useState(0);

  const baseId = useId();
  const listboxId = `${baseId}-listbox`;

  const verifiedValuesRef = useRef<Set<string>>(new Set());
  const containerRef = useRef<HTMLDivElement>(null);
  const onValidityChangeRef = useRef(onValidityChange);
  onValidityChangeRef.current = onValidityChange;

  useEffect(() => {
    const cleanInit = initialVerifiedValue.trim().toLowerCase();
    if (cleanInit) {
      verifiedValuesRef.current.add(cleanInit);
    }
  }, [initialVerifiedValue]);

  const normalizedVal = value.trim().toLowerCase();
  const isVerified =
    !requireVerifiedSelection ||
    (normalizedVal.length > 0 && verifiedValuesRef.current.has(normalizedVal));

  useEffect(() => {
    onValidityChangeRef.current?.(isVerified);
  }, [isVerified]);

  useEffect(() => {
    if (disabled) {
      setDropdownOpen(false);
      return;
    }

    const q = value.trim();
    if (q.length < 2 || verifiedValuesRef.current.has(q.toLowerCase())) {
      setOptions([]);
      setLoading(false);
      setFetchError(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setFetchError(null);
      try {
        const res = await searchWorldLocations(q, controller.signal);
        if (controller.signal.aborted) return;
        setOptions(res);
        setHighlightedIdx(res.length > 0 ? 0 : -1);
      } catch (err) {
        if (controller.signal.aborted) return;
        setOptions([]);
        setFetchError(err instanceof Error ? err.message : 'Location search failed.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value, disabled, retryTick]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectOption = (opt: WorldLocationOption) => {
    const label = opt.label.slice(0, maxLength);
    verifiedValuesRef.current.add(label.trim().toLowerCase());
    onChange(label);
    onSelectLocation?.(opt);
    onValidityChange?.(true);
    setOptions([]);
    setDropdownOpen(false);
    setFetchError(null);
    setHighlightedIdx(-1);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen || options.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev <= 0 ? options.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && highlightedIdx >= 0 && options[highlightedIdx]) {
      e.preventDefault();
      selectOption(options[highlightedIdx]);
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
    }
  };

  const showDropdown =
    dropdownOpen &&
    !disabled &&
    value.trim().length >= 2 &&
    !isVerified &&
    (loading || Boolean(fetchError) || options.length > 0 || value.trim().length >= 2);

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      <div className="relative">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={showDropdown}
          aria-autocomplete="list"
          aria-controls={showDropdown ? listboxId : undefined}
          aria-activedescendant={
            showDropdown && highlightedIdx >= 0 && options[highlightedIdx]
              ? `${baseId}-opt-${highlightedIdx}`
              : undefined
          }
          required={required}
          disabled={disabled}
          maxLength={maxLength}
          autoComplete="off"
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={value}
          onFocus={() => {
            if (!isVerified && value.trim().length >= 2) {
              setDropdownOpen(true);
            }
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setDropdownOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className={`${className} ${requireVerifiedSelection && value.trim() ? 'pr-8' : ''}`}
        />

        {requireVerifiedSelection && value.trim().length > 0 && (
          <span
            className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 text-slate-400 animate-spin" />
            ) : isVerified ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-green-700" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
            )}
          </span>
        )}
      </div>

      {showValidationHint && requireVerifiedSelection && value.trim().length > 0 && (
        <p
          aria-live="polite"
          className={`mt-1 text-[11px] leading-tight ${
            isVerified ? 'text-green-700' : 'text-amber-800'
          }`}
        >
          {isVerified
            ? 'Verified worldwide location'
            : 'Choose a matching real-world location from the dropdown'}
        </p>
      )}

      {showDropdown && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 mt-1 z-50 bg-white border border-slate-200 rounded-xl shadow-lg max-h-60 overflow-y-auto divide-y divide-slate-100"
        >
          {loading && (
            <div className="px-3 py-2.5 text-xs text-slate-500 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin ts-accent-text" />
              <span>Searching real locations worldwide...</span>
            </div>
          )}

          {!loading && fetchError && (
            <div className="px-3 py-2.5 text-xs text-amber-900 bg-amber-50 flex items-center justify-between gap-2">
              <span className="truncate">{fetchError}</span>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setRetryTick((t) => t + 1);
                }}
                className="font-semibold ts-accent-text hover:underline shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {!loading && !fetchError && options.length === 0 && (
            <div className="px-3 py-2.5 text-xs text-slate-500">
              No matching real-world location found. Try a valid city, landmark, or country name.
            </div>
          )}

          {!loading &&
            !fetchError &&
            options.map((opt, idx) => {
              const isHighlighted = idx === highlightedIdx;
              return (
                <button
                  key={opt.id}
                  id={`${baseId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isHighlighted}
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectOption(opt);
                  }}
                  className={`w-full text-left px-3 py-2.5 transition-colors flex items-start justify-between gap-2 ${
                    isHighlighted ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <MapPin className="w-3.5 h-3.5 ts-accent-text shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{opt.name}</p>
                      <p className="text-[11px] text-slate-600 truncate">{opt.subtitle}</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-medium text-slate-600 shrink-0 pt-0.5">
                    {opt.placeType}
                  </span>
                </button>
              );
            })}
        </div>
      )}
    </div>
  );
}
