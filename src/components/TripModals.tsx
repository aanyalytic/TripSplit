import { FormEvent, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { WORLD_CURRENCIES } from '../lib/currency';
import { formatAppErrorMessage } from '../lib/tripHelpers';
import { GenderOption } from '../types/trip';
import { AccessibleModal } from './AccessibleModal';
import { LocationAutocompleteInput } from './LocationAutocompleteInput';

interface CreateTripModalProps {
  open: boolean;
  defaultAdminName: string;
  isSignedIn: boolean;
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    adminName: string;
    origin: string;
    destination: string;
    startDate: string;
    endDate: string;
    baseCurrency: string;
    adminGender: GenderOption;
  }) => Promise<void>;
}

export function CreateTripModal({
  open,
  defaultAdminName,
  isSignedIn,
  onClose,
  onSubmit,
}: CreateTripModalProps) {
  const [name, setName] = useState('');
  const [adminName, setAdminName] = useState(defaultAdminName);
  const [origin, setOrigin] = useState('');
  const [originValid, setOriginValid] = useState(false);
  const [destination, setDestination] = useState('');
  const [destinationValid, setDestinationValid] = useState(false);
  const [startDate, setStartDate] = useState('2026-12-20');
  const [endDate, setEndDate] = useState('2026-12-25');
  const [baseCurrency, setBaseCurrency] = useState('INR');
  const [adminGender, setAdminGender] = useState<GenderOption>('prefer-not-to-say');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setAdminName(defaultAdminName);
      setError(null);
    }
  }, [open, defaultAdminName]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminName.trim()) {
      setError('Please enter the trip admin name.');
      return;
    }
    if (!name.trim() || !origin.trim() || !destination.trim()) {
      setError('Trip name, origin, and destination are required.');
      return;
    }
    if (!originValid || !destinationValid) {
      setError('Please select valid real-world locations for both Origin and Destination from the dropdown list.');
      return;
    }
    if (endDate < startDate) {
      setError('End date cannot be earlier than start date.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        name: name.trim(),
        adminName: adminName.trim(),
        origin: origin.trim(),
        destination: destination.trim(),
        startDate,
        endDate,
        baseCurrency,
        adminGender,
      });
      setName('');
      setOrigin('');
      setDestination('');
      onClose();
    } catch (err) {
      setError(formatAppErrorMessage(err, 'Failed to create trip.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AccessibleModal
      open={open}
      onClose={onClose}
      labelledBy="create-trip-modal-title"
      maxWidthClass="max-w-lg"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id="create-trip-modal-title" className="text-lg font-semibold text-slate-900">
          Create New Trip
        </h3>
        <button
          type="button"
          aria-label="Close create trip modal"
          onClick={onClose}
          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg ts-press"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {error && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
          {error}
        </div>
      )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="create-admin-name" className="block text-xs font-medium text-slate-700 mb-1">
                Your Name (Trip Admin)
              </label>
              <input
                id="create-admin-name"
                type="text"
                required
                maxLength={80}
                placeholder="Enter your name (e.g., Priya)"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                {isSignedIn && defaultAdminName
                  ? 'Synced from your Google account (editable).'
                  : 'Required — never assumed automatically.'}
              </p>
            </div>

            <div>
              <label htmlFor="create-admin-gender" className="block text-xs font-medium text-slate-700 mb-1">
                Your Gender Profile
              </label>
              <select
                id="create-admin-gender"
                value={adminGender}
                onChange={(e) => setAdminGender(e.target.value as GenderOption)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white ts-input"
              >
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="non-binary">Non-Binary</option>
                <option value="prefer-not-to-say">Prefer not to say</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="create-trip-name" className="block text-xs font-medium text-slate-700 mb-1">
              Trip Name
            </label>
            <input
              id="create-trip-name"
              type="text"
              required
              maxLength={120}
              placeholder="e.g., Swiss Alps & Zurich Getaway"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="create-trip-origin" className="block text-xs font-medium text-slate-700 mb-1">
                Origin (Verified Worldwide Place)
              </label>
              <LocationAutocompleteInput
                id="create-trip-origin"
                maxLength={120}
                placeholder="Type city or place (e.g., London)..."
                value={origin}
                onChange={setOrigin}
                onValidityChange={setOriginValid}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input"
              />
            </div>
            <div>
              <label htmlFor="create-trip-destination" className="block text-xs font-medium text-slate-700 mb-1">
                Destination (Verified Worldwide Place)
              </label>
              <LocationAutocompleteInput
                id="create-trip-destination"
                maxLength={120}
                placeholder="Type city or place (e.g., Zurich)..."
                value={destination}
                onChange={setDestination}
                onValidityChange={setDestinationValid}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="create-trip-start" className="block text-xs font-medium text-slate-700 mb-1">
                Start Date
              </label>
              <input
                id="create-trip-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg ts-input"
              />
            </div>
            <div>
              <label htmlFor="create-trip-end" className="block text-xs font-medium text-slate-700 mb-1">
                End Date
              </label>
              <input
                id="create-trip-end"
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg ts-input"
              />
            </div>
          </div>

          <div>
            <label htmlFor="create-trip-currency" className="block text-xs font-medium text-slate-700 mb-1">
              Base Currency
            </label>
            <select
              id="create-trip-currency"
              value={baseCurrency}
              onChange={(e) => setBaseCurrency(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white ts-input"
            >
              {WORLD_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name} ({c.symbol})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg ts-press min-h-[40px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white ts-accent-bg ts-press disabled:opacity-50 rounded-lg min-h-[40px]"
            >
              {saving ? 'Creating...' : 'Create Trip'}
            </button>
          </div>
        </form>
    </AccessibleModal>
  );
}

interface JoinTripModalProps {
  open: boolean;
  initialCode?: string;
  isSignedIn: boolean;
  defaultName: string;
  onClose: () => void;
  onSignInFirst: () => void;
  onSubmit: (data: { joinCode: string; name: string; gender: GenderOption }) => Promise<void>;
}

export function JoinTripModal({
  open,
  initialCode = '',
  isSignedIn,
  defaultName,
  onClose,
  onSignInFirst,
  onSubmit,
}: JoinTripModalProps) {
  const [joinCode, setJoinCode] = useState(initialCode);
  const [name, setName] = useState(defaultName);
  const [gender, setGender] = useState<GenderOption>('prefer-not-to-say');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      if (initialCode) setJoinCode(initialCode);
      setName((prev) => prev || defaultName);
      setError(null);
    }
  }, [open, initialCode, defaultName]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      onSignInFirst();
      return;
    }
    setJoining(true);
    setError(null);
    try {
      await onSubmit({ joinCode: joinCode || initialCode, name, gender });
      onClose();
    } catch (err) {
      setError(formatAppErrorMessage(err, 'Unable to join trip.'));
    } finally {
      setJoining(false);
    }
  };

  return (
    <AccessibleModal
      open={open}
      onClose={onClose}
      labelledBy="join-trip-modal-title"
      maxWidthClass="max-w-md"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id="join-trip-modal-title" className="text-lg font-semibold text-slate-900">
          Join Collaborative Trip
        </h3>
        <button
          type="button"
          aria-label="Close join trip modal"
          onClick={onClose}
          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg ts-press"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
      <p className="text-xs text-slate-600">
        Enter a trip join code to collaborate in real time. Your join date and time will be recorded automatically.
      </p>

      {!isSignedIn && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
          Sign in with Google to join cloud-synced trips across collaborators.
        </div>
      )}

      {error && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="join-trip-code" className="block text-xs font-medium text-slate-700 mb-1">
            Join Code
          </label>
          <input
            id="join-trip-code"
            type="text"
            required
            placeholder="e.g., RAJ2026"
            value={joinCode || initialCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg ts-input"
          />
        </div>

        <div>
          <label htmlFor="join-trip-name" className="block text-xs font-medium text-slate-700 mb-1">
            Your Display Name
          </label>
          <input
            id="join-trip-name"
            type="text"
            required
            maxLength={80}
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input"
          />
        </div>

        <div>
          <label htmlFor="join-trip-gender" className="block text-xs font-medium text-slate-700 mb-1">
            Gender
          </label>
          <select
            id="join-trip-gender"
            value={gender}
            onChange={(e) => setGender(e.target.value as GenderOption)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white ts-input"
          >
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="non-binary">Non-Binary</option>
            <option value="prefer-not-to-say">Prefer not to say</option>
          </select>
        </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg ts-press min-h-[40px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={joining}
              className="px-4 py-2 text-sm font-semibold text-white ts-accent-bg ts-press rounded-lg min-h-[40px]"
            >
              {!isSignedIn ? 'Sign in to Join' : joining ? 'Joining...' : 'Join Trip'}
            </button>
          </div>
        </form>
    </AccessibleModal>
  );
}
