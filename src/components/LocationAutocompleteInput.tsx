interface LocationAutocompleteInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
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
  placeholder = 'Enter city, landmark, hotel, or address...',
  maxLength = 160,
  disabled = false,
  required = true,
  className = 'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input',
  ariaLabel,
}: LocationAutocompleteInputProps) {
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
