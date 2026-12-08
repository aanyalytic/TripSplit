import { FormEvent, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowRight,
  Calendar,
  Check,
  Compass,
  LogOut,
  MapPin,
  RotateCcw,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import openingHorizonImg from '../assets/images/opening_trip_horizon_1796725134732.jpg';
import { WORLD_CURRENCIES } from '../lib/currency';
import { addDaysYmd, canDeleteTrip, formatAppErrorMessage, shortPlaceName } from '../lib/tripHelpers';
import { GenderOption, Trip } from '../types/trip';
import { GoogleSignInButton } from './GoogleSignInButton';
import { LocationAutocompleteInput } from './LocationAutocompleteInput';

interface OpeningPageProps {
  trips: Trip[];
  isCloudMode: boolean;
  cloudLoading: boolean;
  user: User | null;
  authBusy: boolean;
  defaultAdminName: string;
  todayDateKey: string;
  errorBanner: string | null;
  onDismissError: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onCreateTrip: (data: {
    name: string;
    adminName: string;
    origin: string;
    destination: string;
    startDate: string;
    endDate: string;
    baseCurrency: string;
    adminGender: GenderOption;
  }) => Promise<void>;
  onSelectTrip: (tripId: string) => void;
  onDeleteTrip: (trip: Trip) => Promise<void>;
  onOpenJoinModal: () => void;
  onLoadDemoTrip: () => Promise<void>;
}

export function OpeningPage({
  trips,
  isCloudMode,
  cloudLoading,
  user,
  authBusy,
  defaultAdminName,
  todayDateKey,
  errorBanner,
  onDismissError,
  onSignIn,
  onSignOut,
  onCreateTrip,
  onSelectTrip,
  onDeleteTrip,
  onOpenJoinModal,
  onLoadDemoTrip,
}: OpeningPageProps) {
  const [name, setName] = useState('');
  const [adminName, setAdminName] = useState(defaultAdminName);
  const [origin, setOrigin] = useState('');
  const [originValid, setOriginValid] = useState(false);
  const [destination, setDestination] = useState('');
  const [destinationValid, setDestinationValid] = useState(false);
  const [startDate, setStartDate] = useState(() => addDaysYmd(todayDateKey, 2));
  const [endDate, setEndDate] = useState(() => addDaysYmd(todayDateKey, 7));
  const [baseCurrency, setBaseCurrency] = useState('INR');
  const [adminGender, setAdminGender] = useState<GenderOption>('prefer-not-to-say');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  useEffect(() => {
    if (defaultAdminName) {
      setAdminName((prev) => prev || defaultAdminName);
    }
  }, [defaultAdminName]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminName.trim()) {
      setFormError('Please enter your name (Trip Admin).');
      return;
    }
    if (!name.trim() || !origin.trim() || !destination.trim()) {
      setFormError('Trip name, origin, and destination are required.');
      return;
    }
    if (!originValid || !destinationValid) {
      setFormError(
        'Please select verified real-world places for both Origin and Destination from the dropdown.'
      );
      return;
    }
    if (endDate < startDate) {
      setFormError('End date cannot be earlier than start date.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      await onCreateTrip({
        name: name.trim(),
        adminName: adminName.trim(),
        origin: origin.trim(),
        destination: destination.trim(),
        startDate,
        endDate,
        baseCurrency,
        adminGender,
      });
    } catch (err) {
      setFormError(formatAppErrorMessage(err, 'Unable to create trip.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async (trip: Trip) => {
    setDeletingId(trip.id);
    try {
      await onDeleteTrip(trip);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const handleLoadDemo = async () => {
    setLoadingDemo(true);
    try {
      await onLoadDemoTrip();
    } finally {
      setLoadingDemo(false);
    }
  };

  return (
    <div className="min-h-screen ts-shell-bg text-slate-900 flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:bg-slate-900 focus:text-white focus:text-xs focus:font-semibold focus:rounded-lg"
      >
        Skip to main content
      </a>
      {/* Clean 3-Zone Top Header */}
      <header className="sticky top-0 z-30 ts-header-glass backdrop-blur-md border-b">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            TripSplit
          </span>

          <nav
            aria-label="Opening navigation"
            className="hidden md:flex items-center gap-6 text-[13px] font-medium text-slate-600"
          >
            <a
              href="#new-trip-planner"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Plan Trip
            </a>
            <a
              href="#saved-trips-panel"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Saved Trips
            </a>
            <button
              type="button"
              onClick={onOpenJoinModal}
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Join via Code
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <div className="flex items-center gap-2.5 text-xs text-slate-600">
                <span className="hidden sm:inline truncate max-w-[150px] font-medium text-slate-800">
                  {user.displayName || user.email}
                </span>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg ts-press whitespace-nowrap shrink-0 min-h-[38px]"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            ) : (
              <GoogleSignInButton
                disabled={authBusy}
                label={authBusy ? 'Connecting...' : 'Sign in with Google'}
                onClick={onSignIn}
              />
            )}
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-6 focus:outline-none"
      >
        {errorBanner && (
          <div
            role="alert"
            className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start justify-between gap-3 text-xs text-red-900"
          >
            <span>{errorBanner}</span>
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={onDismissError}
              className="text-red-700 hover:text-red-900 shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-stretch">
          {/* Primary Left Column: Hero Greeting + Direct New Trip Input Form */}
          <section
            id="new-trip-planner"
            className="lg:col-span-7 flex flex-col justify-between bg-white border ts-theme-border rounded-2xl p-6 sm:p-8 shadow-xs ts-card space-y-6"
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-medium ts-accent-text">Multi-Stop Planner &amp; Settlement</span>
                <span aria-hidden="true">·</span>
                <span>{isCloudMode ? 'Cloud Firestore Sync Active' : 'Instant Local Sandbox'}</span>
              </div>

              <h1
                className="font-bold tracking-tight text-slate-900 leading-[1.08] text-balance max-w-xl"
                style={{ fontSize: 'clamp(2rem, 3.6vw, 3.25rem)' }}
              >
                Say hello to trips, with TripSplit
              </h1>

              <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-xl">
                Start a fresh group journey below with verified stops, multi-currency expense splitting,
                late-joiner protection, and live route maps—or reopen any saved trip on the side.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 pt-1 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2 pt-3">
                <h2 className="text-sm font-semibold text-slate-900">Start a New Trip</h2>
                <span className="text-xs text-slate-500">
                  Opens directly into your new itinerary
                </span>
              </div>

              {formError && (
                <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="opening-trip-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Trip Name
                  </label>
                  <input
                    id="opening-trip-name"
                    type="text"
                    required
                    maxLength={120}
                    placeholder="e.g., Himachal Backpacking Loop"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg ts-input bg-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="opening-admin-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Your Name (Trip Admin)
                  </label>
                  <input
                    id="opening-admin-name"
                    type="text"
                    required
                    maxLength={80}
                    placeholder="e.g., Aanya"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg ts-input bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="opening-trip-origin"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Starting Place (Origin)
                  </label>
                  <LocationAutocompleteInput
                    id="opening-trip-origin"
                    maxLength={120}
                    placeholder="Search city or town (e.g., Delhi)..."
                    value={origin}
                    onChange={setOrigin}
                    onValidityChange={setOriginValid}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg ts-input bg-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="opening-trip-destination"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Final Destination
                  </label>
                  <LocationAutocompleteInput
                    id="opening-trip-destination"
                    maxLength={120}
                    placeholder="Search city or town (e.g., Manali)..."
                    value={destination}
                    onChange={setDestination}
                    onValidityChange={setDestinationValid}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg ts-input bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label
                    htmlFor="opening-trip-start"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Start Date
                  </label>
                  <input
                    id="opening-trip-start"
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg ts-input bg-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="opening-trip-end"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    End Date
                  </label>
                  <input
                    id="opening-trip-end"
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg ts-input bg-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="opening-trip-currency"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Base Currency
                  </label>
                  <select
                    id="opening-trip-currency"
                    value={baseCurrency}
                    onChange={(e) => setBaseCurrency(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white ts-input"
                  >
                    {WORLD_CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.symbol}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3.5 pt-1">
                <div className="sm:w-52">
                  <label
                    htmlFor="opening-admin-gender"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Gender Profile
                  </label>
                  <select
                    id="opening-admin-gender"
                    value={adminGender}
                    onChange={(e) => setAdminGender(e.target.value as GenderOption)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white ts-input"
                  >
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="non-binary">Non-Binary</option>
                    <option value="prefer-not-to-say">Prefer not to say</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onOpenJoinModal}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg ts-press min-h-[42px] whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    Join with Code
                  </button>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white ts-accent-bg ts-press disabled:opacity-50 rounded-lg min-h-[42px] whitespace-nowrap shrink-0 shadow-sm"
                  >
                    <span>{submitting ? 'Creating Trip...' : 'Create & Open Trip'}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </form>
          </section>

          {/* Right Side Panel: Visual Header + Old / Saved Trips Explorer with Remove Option */}
          <aside
            id="saved-trips-panel"
            aria-label="Saved trips"
            className="lg:col-span-5 flex flex-col bg-white border ts-theme-border rounded-2xl overflow-hidden shadow-xs ts-card"
          >
            {/* Scenic Travel Artwork Header with CSS Fallback */}
            <div className="relative h-44 sm:h-48 w-full bg-gradient-to-br from-teal-900 via-teal-800 to-amber-700 overflow-hidden shrink-0">
              {!heroImgFailed ? (
                <img
                  src={openingHorizonImg}
                  alt="Scenic winding coastal and mountain road trip at sunrise"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Compass className="w-10 h-10 text-white/80" aria-hidden="true" />
                </div>
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 flex items-end justify-between gap-3 text-white">
                <div>
                  <p className="text-xs text-white/80">
                    {isCloudMode ? 'Your Firestore Trips' : 'Saved Browser Trips'}
                  </p>
                  <h2 className="text-base font-semibold tracking-tight">
                    Past &amp; Ongoing Trips ({trips.length})
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={loadingDemo}
                  onClick={handleLoadDemo}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/25 rounded-lg ts-press whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  {loadingDemo ? 'Loading...' : isCloudMode ? 'Load Demo' : 'Restore Demo'}
                </button>
              </div>
            </div>

            {/* Saved Trips List */}
            <div className="flex-1 flex flex-col justify-between p-5 space-y-4">
              {cloudLoading && trips.length === 0 ? (
                <div className="space-y-3 py-2 animate-pulse">
                  <div className="h-16 bg-slate-100 rounded-xl" />
                  <div className="h-16 bg-slate-100 rounded-xl" />
                </div>
              ) : trips.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-3">
                  <MapPin className="w-8 h-8 ts-accent-text mx-auto opacity-80" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900">No saved trips yet</p>
                    <p className="text-xs text-slate-500 max-w-xs mx-auto">
                      Create your own trip on the left or restore the Rajasthan Heritage sample trip to explore.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={loadingDemo}
                    onClick={handleLoadDemo}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg ts-press"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Load Rajasthan Demo Trip
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto -mx-2 px-2">
                  {trips.map((trip) => {
                    const isConfirming = confirmDeleteId === trip.id;
                    const isDeleting = deletingId === trip.id;
                    const deletable = canDeleteTrip(trip, isCloudMode, user?.uid, user?.email);

                    return (
                      <li
                        key={trip.id}
                        className="py-3.5 first:pt-1 last:pb-1 flex flex-col gap-2"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => onSelectTrip(trip.id)}
                            className="text-left group min-w-0 flex-1 ts-focus rounded"
                          >
                            <div className="text-sm font-semibold text-slate-900 group-hover:ts-accent-text transition-colors truncate">
                              {trip.name}
                            </div>
                            <div className="text-xs text-slate-600 truncate mt-0.5">
                              {shortPlaceName(trip.origin)} → {shortPlaceName(trip.destination)}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 font-mono tabular-nums mt-1">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-slate-500" aria-hidden="true" />
                                {trip.startDate} to {trip.endDate}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{trip.baseCurrency}</span>
                              <span aria-hidden="true">·</span>
                              <span className={trip.status === 'closed' ? 'text-slate-700 font-sans font-medium' : 'ts-accent-text font-sans font-medium'}>
                                {trip.status === 'closed' ? 'Closed' : 'Active'}
                              </span>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                            <button
                              type="button"
                              onClick={() => onSelectTrip(trip.id)}
                              className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg ts-press whitespace-nowrap min-h-[36px]"
                            >
                              Explore
                            </button>

                            {deletable && !isConfirming && (
                              <button
                                type="button"
                                aria-label={`Remove ${trip.name}`}
                                title="Remove trip"
                                onClick={() => setConfirmDeleteId(trip.id)}
                                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors ts-press"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>

                        {isConfirming && (
                          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs">
                            <span className="text-red-900 font-medium truncate">
                              Remove this trip permanently?
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded ts-press"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => void handleConfirmDelete(trip)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded ts-press disabled:opacity-50"
                              >
                                <Check className="w-3 h-3" aria-hidden="true" />
                                {isDeleting ? 'Removing...' : 'Remove'}
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  {isCloudMode
                    ? 'Synced with your Google account'
                    : 'Stored locally across refreshes'}
                </span>
                {!isCloudMode && (
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="font-semibold ts-accent-text hover:underline whitespace-nowrap ts-press"
                  >
                    Sync to Firestore →
                  </button>
                )}
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
