import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Calendar,
  ChevronRight,
  Clock,
  CloudSun,
  Edit3,
  MapPin,
  Sparkles,
} from 'lucide-react';
import {
  FoodPreference,
  LuxuryTier,
  MemberBalance,
  SettlementTransaction,
  Trip,
  TripMember,
  TripStop,
} from '../types/trip';
import { convertCurrency, formatMoney } from '../lib/currency';
import {
  estimateUpfrontBills,
  FOOD_PREFERENCE_LABELS,
  LUXURY_TIER_LABELS,
} from '../lib/estimator';
import { computeTripDateProgress, getLiveClockSnapshot } from '../lib/dateProgress';
import { resolveTripVisualTarget } from '../lib/destinationVisuals';
import { formatDurationMinutes, validateStopTimeline } from '../lib/routeEngine';
import { WeatherTheme } from '../lib/weatherTheme';
import { formatTemp } from '../services/weatherService';
import { ActiveTab } from './TopBar';
import { CalendarSyncPanel } from './CalendarSyncPanel';
import { DestinationCorridorVisual } from './DestinationCorridorVisual';
import { TripWeatherForecast } from './TripWeatherForecast';
import { TripWeatherState } from './TripWeatherLoader';
import { LocationAutocompleteInput } from './LocationAutocompleteInput';

type OverviewSubTab = 'pulse' | 'estimator' | 'weather';

interface OverviewViewProps {
  trip: Trip;
  members: TripMember[];
  stops: TripStop[];
  totalSpendBase: number;
  balances: MemberBalance[];
  settlements: SettlementTransaction[];
  displayCurrency: string;
  hasMapsApiKey: boolean;
  nowMs: number;
  activeTimeZone: string;
  calendarToken: string | null;
  weatherState: TripWeatherState | null;
  weatherTheme: WeatherTheme;
  customRates?: Record<string, number>;
  onNavigate: (tab: ActiveTab) => void;
  onUpdateMemberPreference: (
    memberId: string,
    patch: Partial<Pick<TripMember, 'luxuryTier' | 'foodPreference' | 'extraCost'>>
  ) => void;
  onConnectCalendar: () => Promise<string | null>;
  onCalendarTokenExpired: () => void;
  onTimeZoneSynced: (timeZone: string) => void;
  onSaveStops: (nextStops: TripStop[]) => Promise<void>;
  onUpdateTripDestination: (destination: string) => Promise<void>;
  onRefreshWeather: () => void;
}

export function OverviewView({
  trip,
  members,
  stops,
  totalSpendBase,
  balances,
  settlements,
  displayCurrency,
  hasMapsApiKey,
  nowMs,
  activeTimeZone,
  calendarToken,
  weatherState,
  weatherTheme,
  customRates,
  onNavigate,
  onUpdateMemberPreference,
  onConnectCalendar,
  onCalendarTokenExpired,
  onTimeZoneSynced,
  onSaveStops,
  onUpdateTripDestination,
  onRefreshWeather,
}: OverviewViewProps) {
  const [subTab, setSubTab] = useState<OverviewSubTab>('pulse');
  const [editingDestination, setEditingDestination] = useState(false);
  const [destinationDraft, setDestinationDraft] = useState(trip.destination);
  const [savingDestination, setSavingDestination] = useState(false);
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);

  useEffect(() => {
    setDestinationDraft(trip.destination);
    setEditingDestination(false);
  }, [trip.id, trip.destination]);

  const liveClock = getLiveClockSnapshot(nowMs, activeTimeZone);
  const dateProgress = computeTripDateProgress(trip, stops, nowMs, activeTimeZone);
  const visualTarget = resolveTripVisualTarget(trip, stops, dateProgress);

  const fmt = (amountInBase: number) => {
    const converted = convertCurrency(amountInBase, trip.baseCurrency, displayCurrency, customRates);
    return formatMoney(converted, displayCurrency);
  };

  const activeMembers = members.filter((m) => m.isActive);
  const perPersonAvg =
    activeMembers.length > 0 ? totalSpendBase / activeMembers.length : 0;

  const timeline = validateStopTimeline(stops);
  const routeCorridorText =
    stops.length > 0
      ? stops
          .slice()
          .sort((a, b) => a.order - b.order)
          .map((s) => s.location.split(',')[0])
          .join(' → ')
      : `${trip.origin} → ${trip.destination}`;

  const estimate = estimateUpfrontBills({
    members,
    startDate: trip.startDate,
    endDate: trip.endDate,
    baseCurrency: trip.baseCurrency,
    origin: trip.origin,
    destination: trip.destination,
    stops,
    customRatesPerUSD: customRates,
  });

  const todayOrFirstWeather =
    weatherState?.days.find((d) => d.dateKey === liveClock.todayDateKey && d.forecast) ??
    weatherState?.days.find((d) => Boolean(d.forecast)) ??
    null;

  return (
    <div className="space-y-6">
      {/* Hero Summary Card with subtle weather-adaptive tint */}
      <section
        style={{ background: weatherTheme.heroGlowGradient }}
        className="border border-slate-200/90 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch shadow-xs ts-card"
      >
        <div className="lg:col-span-7 p-6 sm:p-7 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-medium text-slate-700">
                {trip.origin} to {trip.destination}
              </span>
              {trip.status === 'active' && !editingDestination && (
                <button
                  type="button"
                  onClick={() => {
                    setDestinationDraft(trip.destination);
                    setEditingDestination(true);
                  }}
                  className="inline-flex items-center gap-1 ts-accent-text hover:underline font-medium ts-press"
                  title="Alter final trip destination"
                >
                  <Edit3 className="w-3 h-3" />
                  Change destination
                </button>
              )}
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{trip.startDate} – {trip.endDate}</span>
              <span aria-hidden="true">·</span>
              <span>Base {trip.baseCurrency}</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  trip.status === 'active'
                    ? 'ts-accent-text font-semibold'
                    : 'text-slate-700 font-semibold'
                }
              >
                {trip.status === 'active' ? 'Active Trip' : 'Closed & Settled'}
              </span>
            </div>

            {editingDestination && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const clean = destinationDraft.trim();
                  if (!clean || savingDestination) return;
                  if (clean === trip.destination) {
                    setEditingDestination(false);
                    return;
                  }
                  setSavingDestination(true);
                  try {
                    await onUpdateTripDestination(clean);
                    setEditingDestination(false);
                  } finally {
                    setSavingDestination(false);
                  }
                }}
                className="flex flex-wrap items-center gap-2 p-2.5 bg-white/90 border border-slate-200 rounded-xl max-w-xl"
              >
                <label htmlFor="overview-dest-input" className="text-xs font-medium text-slate-700 shrink-0">
                  Final Destination:
                </label>
                <LocationAutocompleteInput
                  id="overview-dest-input"
                  hasMapsApiKey={hasMapsApiKey}
                  maxLength={120}
                  disabled={savingDestination}
                  placeholder="Enter new final destination..."
                  value={destinationDraft}
                  onChange={setDestinationDraft}
                  onPlacePicked={(picked) =>
                    setDestinationDraft((picked.formattedAddress || picked.name).slice(0, 120))
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white ts-input"
                />
                <button
                  type="submit"
                  disabled={savingDestination || !destinationDraft.trim()}
                  className="px-3 py-1.5 text-xs font-semibold text-white ts-accent-bg ts-press disabled:opacity-50 rounded-lg"
                >
                  {savingDestination ? 'Saving...' : 'Save'}
                </button>
                <button
                  type="button"
                  disabled={savingDestination}
                  onClick={() => {
                    setDestinationDraft(trip.destination);
                    setEditingDestination(false);
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
              </form>
            )}

            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
              {trip.name}
            </h1>

            <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
              {stops.length} planned route stops across {estimate.days} days ({estimate.nights} nights),
              with {activeMembers.length} active {activeMembers.length === 1 ? 'traveler' : 'travelers'} and{' '}
              {formatDurationMinutes(timeline.totalTravelMinutes)} of scheduled transit time.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('expenses')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white ts-accent-bg ts-press rounded-xl min-h-[44px] shadow-sm"
            >
              Manage Expenses
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('route')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 ts-press rounded-xl min-h-[44px]"
            >
              Route &amp; Map
            </button>
            <button
              type="button"
              onClick={() => setSubTab('estimator')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium ts-accent-text ts-soft-surface border hover:opacity-90 ts-press rounded-xl min-h-[44px]"
            >
              <Calculator className="w-4 h-4" />
              Upfront Estimator
            </button>
          </div>
        </div>

        {/* Right visual slot */}
        <DestinationCorridorVisual
          visualTarget={visualTarget}
          routeCorridorText={routeCorridorText}
          hasMapsApiKey={hasMapsApiKey}
        />
      </section>

      {/* Interactive 4-Column KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate('expenses')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-1 ts-card ts-card-interactive ts-press group"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Total Group Spend</p>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-600 transition-transform group-hover:translate-x-0.5" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {fmt(totalSpendBase)}
          </p>
          <p className="text-xs text-slate-500">Base: {formatMoney(totalSpendBase, trip.baseCurrency)}</p>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('estimator')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-1 ts-card ts-card-interactive ts-press group"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Avg Spend / Traveler</p>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-600 transition-transform group-hover:translate-x-0.5" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {fmt(perPersonAvg)}
          </p>
          <p className="text-xs text-slate-500">{activeMembers.length} active of {members.length} total</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('route')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-1 ts-card ts-card-interactive ts-press group"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Route Stops &amp; Transit</p>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-600 transition-transform group-hover:translate-x-0.5" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {stops.length} stops
          </p>
          <p className="text-xs text-slate-500 truncate">
            {timeline.valid ? 'Timeline valid' : `${timeline.errors.length} issue(s)`} · {formatDurationMinutes(timeline.totalTravelMinutes)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('settlement')}
          className="text-left bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-1 ts-card ts-card-interactive ts-press group"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Settlement Payments</p>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-600 transition-transform group-hover:translate-x-0.5" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {settlements.length}
          </p>
          <p className="text-xs text-slate-500">
            {settlements.length === 0 ? 'All balances settled' : 'Transfers to clear debts'}
          </p>
        </button>
      </section>

      {/* Clean Segmented Sub-Navigation (Prevents single-long-page cramming) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Overview sections"
          className="inline-flex items-center gap-1 p-1 bg-slate-200/75 rounded-xl self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'pulse'}
            onClick={() => setSubTab('pulse')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ts-press ${
              subTab === 'pulse'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 ts-accent-text" />
            Trip Pulse
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'estimator'}
            onClick={() => setSubTab('estimator')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ts-press ${
              subTab === 'estimator'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calculator className="w-3.5 h-3.5 ts-accent-text" />
            Upfront Estimator
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'weather'}
            onClick={() => setSubTab('weather')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ts-press ${
              subTab === 'weather'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CloudSun className="w-3.5 h-3.5 ts-accent-text" />
            Weather &amp; Calendar
          </button>
        </div>

        <p className="text-xs text-slate-500">
          {subTab === 'pulse'
            ? 'Live progress, balances, route stops, and quick weather snapshot'
            : subTab === 'estimator'
            ? `Location & mode-adjusted upfront estimate (${estimate.benchmark.regionLabel})`
            : 'Daily trip weather forecast and Google Calendar schedule sync'}
        </p>
      </div>

      {/* Sub-tab 1: Trip Pulse */}
      {subTab === 'pulse' && (
        <div key="pulse" className="space-y-6 tab-panel-enter">
          {/* Trip Progress + Quick Weather & Budget Snapshot */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between space-y-5 ts-card">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold ts-accent-text">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Trip Progress</span>
                  </div>
                  <p className="text-xl font-bold text-slate-900 font-mono tabular-nums">
                    {dateProgress.daysPassed} of {dateProgress.totalDays}{' '}
                    {dateProgress.totalDays === 1 ? 'day' : 'days'} passed
                  </p>
                  <p className="text-xs text-slate-500">
                    {dateProgress.headline} · {dateProgress.subline}
                  </p>
                </div>
                <div className="text-right text-xs font-mono tabular-nums text-slate-600 shrink-0">
                  <div className="font-semibold text-slate-900">{liveClock.formattedDate}</div>
                  <div>{liveClock.formattedTime}</div>
                  <div className="text-[11px] text-slate-400">{liveClock.timeZoneLabel}</div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-600 font-mono tabular-nums">
                  <span>Start: {trip.startDate}</span>
                  <span className="font-semibold ts-accent-text">
                    {dateProgress.progressPercent}% complete
                  </span>
                  <span>End: {trip.endDate}</span>
                </div>

                {/* Continuous Progress Bar */}
                <div
                  role="progressbar"
                  aria-label="Trip Progress"
                  aria-valuenow={dateProgress.progressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-3 w-full bg-slate-100 border border-slate-200/80 rounded-full overflow-hidden"
                >
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${dateProgress.progressPercent}%`,
                      backgroundColor: 'var(--ts-accent)',
                    }}
                  />
                </div>

                {/* Interactive Day-by-Day Segmented Progress Track */}
                {dateProgress.totalDays <= 18 && (
                  <div className="space-y-1.5 pt-1">
                    <div
                      className="grid gap-1"
                      style={{
                        gridTemplateColumns: `repeat(${dateProgress.totalDays}, minmax(0, 1fr))`,
                      }}
                    >
                      {Array.from({ length: dateProgress.totalDays }, (_, idx) => {
                        const dayNum = idx + 1;
                        const isPassed =
                          dateProgress.phase === 'completed' ||
                          (dateProgress.phase === 'active' && dayNum <= dateProgress.daysPassed);
                        const isToday =
                          dateProgress.phase === 'active' && dayNum === dateProgress.currentDay;

                        return (
                          <button
                            key={dayNum}
                            type="button"
                            onMouseEnter={() => setHoveredDay(dayNum)}
                            onMouseLeave={() => setHoveredDay(null)}
                            onFocus={() => setHoveredDay(dayNum)}
                            onBlur={() => setHoveredDay(null)}
                            title={`Day ${dayNum} of ${dateProgress.totalDays}${
                              isToday ? ' (Today)' : isPassed ? ' (Passed)' : ' (Upcoming)'
                            }`}
                            className="space-y-1 text-center group focus:outline-none"
                          >
                            <div
                              className="h-2.5 rounded-sm transition-transform group-hover:scale-y-125"
                              style={{
                                backgroundColor: isPassed
                                  ? 'var(--ts-accent)'
                                  : isToday
                                  ? 'var(--ts-accent-warm)'
                                  : '#E2E8F0',
                                opacity: isToday ? 0.75 : 1,
                              }}
                            />
                            <span
                              className={`block text-[10px] font-mono tabular-nums ${
                                isToday || hoveredDay === dayNum
                                  ? 'font-bold ts-accent-text'
                                  : isPassed
                                  ? 'text-slate-700 font-medium'
                                  : 'text-slate-400'
                              }`}
                            >
                              D{dayNum}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-0.5">
                      <div className="flex flex-wrap items-center gap-4">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-sm inline-block"
                            style={{ backgroundColor: 'var(--ts-accent)' }}
                          />
                          Passed ({dateProgress.daysPassed})
                        </span>
                        {dateProgress.phase === 'active' && (
                          <span className="inline-flex items-center gap-1.5 ts-accent-text font-medium">
                            <span
                              className="w-2.5 h-2.5 rounded-sm inline-block"
                              style={{ backgroundColor: 'var(--ts-accent-warm)' }}
                            />
                            Today (Day {dateProgress.currentDay})
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-sm bg-slate-200 inline-block" />
                          Remaining ({dateProgress.daysRemaining})
                        </span>
                      </div>
                      {hoveredDay !== null && (
                        <span className="font-mono text-slate-700 font-medium">
                          Day {hoveredDay} of {dateProgress.totalDays}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="text-xs text-slate-600 pt-2 border-t border-slate-100">
                {dateProgress.activeStop ? (
                  <span>
                    Now at <strong className="text-slate-900">{dateProgress.activeStop.name}</strong> (until{' '}
                    <span className="font-mono">{dateProgress.activeStop.departureTime.replace('T', ' ')}</span>)
                  </span>
                ) : dateProgress.nextStop ? (
                  <span>
                    Next stop: <strong className="text-slate-900">{dateProgress.nextStop.name}</strong> ·{' '}
                    {dateProgress.stopStatuses[dateProgress.nextStop.id]?.relativeLabel}
                  </span>
                ) : (
                  <span>All scheduled route stops are complete.</span>
                )}
              </div>
            </div>

            {/* Right Column: Interactive Quick Cards for Estimator & Weather/Calendar */}
            <div className="lg:col-span-5 flex flex-col gap-4 justify-between">
              <button
                type="button"
                onClick={() => setSubTab('estimator')}
                className="flex-1 text-left bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-3 ts-card ts-card-interactive ts-press group"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold ts-accent-text">
                      <Calculator className="w-3.5 h-3.5" />
                      <span>Upfront Budget Forecast</span>
                    </div>
                    <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                      {fmt(estimate.groupTotalEstimated)}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {estimate.benchmark.regionLabel} · {estimate.benchmark.modeLabel}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0 mt-1" />
                </div>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-600">
                    Stay {fmt(estimate.benchmark.stayRatesPerNightBase.standard)}/N · Veg {fmt(estimate.benchmark.foodRatesPerDayBase.veg)}/D
                  </span>
                  <span className="font-semibold ts-accent-text">Customize tiers →</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSubTab('weather')}
                className="flex-1 text-left bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-3 ts-card ts-card-interactive ts-press group"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold ts-accent-text">
                      <CloudSun className="w-3.5 h-3.5" />
                      <span>Destination Weather &amp; Calendar</span>
                    </div>
                    <p className="text-base font-bold text-slate-900 mt-1">
                      {todayOrFirstWeather?.forecast
                        ? `${formatTemp(todayOrFirstWeather.forecast.maxTempC, 'C')} / ${formatTemp(
                            todayOrFirstWeather.forecast.minTempC,
                            'C'
                          )} · ${todayOrFirstWeather.forecast.conditionText}`
                        : weatherTheme.label}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {todayOrFirstWeather
                        ? `${todayOrFirstWeather.resolvedLocationLabel} · ${todayOrFirstWeather.forecast?.precipChancePercent ?? 0}% rain`
                        : weatherTheme.atmosphereHint}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0 mt-1" />
                </div>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-600">
                    <Calendar className="w-3.5 h-3.5" />
                    {calendarToken ? 'Google Calendar connected' : 'Sync stops with Calendar'}
                  </span>
                  <span className="font-semibold ts-accent-text">Open forecast →</span>
                </div>
              </button>
            </div>
          </section>

          {/* Two-Column: Live Balances Snapshot + Route Highlights */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4 ts-card">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Live Net Balances</h2>
                  <p className="text-xs text-slate-500">Paid minus share consumed across all recorded expenses</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('settlement')}
                  className="text-xs font-semibold ts-accent-text hover:underline whitespace-nowrap ts-press"
                >
                  View Settlement Plan →
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                      <th className="pb-2.5 font-medium">Traveler</th>
                      <th className="pb-2.5 font-medium text-right">Paid</th>
                      <th className="pb-2.5 font-medium text-right">Consumed</th>
                      <th className="pb-2.5 font-medium text-right">Net Position</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {balances.map((b) => {
                      const isPositive = b.netBalance > 0.005;
                      const isNegative = b.netBalance < -0.005;
                      return (
                        <tr key={b.memberId} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 pr-3">
                            <div className="font-medium text-slate-900">{b.memberName}</div>
                            <div className="text-xs text-slate-500">
                              {b.role === 'admin' ? 'Admin' : 'Member'} · {b.isActive ? 'Active' : 'Left Trip'}
                            </div>
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700">
                            {fmt(b.paid)}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700">
                            {fmt(b.consumed)}
                          </td>
                          <td
                            className={`py-3 pl-2 text-right font-mono tabular-nums font-semibold ${
                              isPositive
                                ? 'text-green-700'
                                : isNegative
                                ? 'text-red-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {isPositive
                              ? `+${fmt(b.netBalance)} (Receives)`
                              : isNegative
                              ? `-${fmt(Math.abs(b.netBalance))} (Owes)`
                              : `${fmt(0)} (Settled)`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4 ts-card">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Route Sequence</h2>
                  <p className="text-xs text-slate-500">Quick overview of planned stops</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('route')}
                  className="text-xs font-semibold ts-accent-text hover:underline whitespace-nowrap ts-press"
                >
                  Open Route Planner →
                </button>
              </div>

              {stops.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  No stops added yet. Open the Route Planner to add your origin, halts, and destination.
                </div>
              ) : (
                <ol className="divide-y divide-slate-100">
                  {stops
                    .slice()
                    .sort((a, b) => a.order - b.order)
                    .map((stop, idx) => (
                      <li
                        key={stop.id}
                        className="py-2.5 flex items-start gap-3 hover:bg-slate-50/70 rounded-lg px-2 -mx-2 transition-colors"
                      >
                        <span className="mt-0.5 text-xs font-mono tabular-nums ts-accent-text font-semibold w-5 shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-900 truncate">{stop.name}</p>
                          <p className="text-xs text-slate-500 flex items-center gap-1.5 truncate">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate">{stop.location}</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">{stop.stopType}</span>
                          </p>
                        </div>
                      </li>
                    ))}
                </ol>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Sub-tab 2: Dedicated Upfront Estimator */}
      {subTab === 'estimator' && (
        <section key="estimator" className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5 ts-card tab-panel-enter">
          <div className="border-b border-slate-200 pb-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Calculator className="w-5 h-5 ts-accent-text mt-0.5 shrink-0" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Upfront Estimated Bill Per Person
                  </h2>
                  <p className="text-xs text-slate-500">
                    Location-, path-, and travel-mode-adjusted budget forecast for {estimate.days} days / {estimate.nights} nights, prorated by each traveler&apos;s join &amp; exit dates, stay tier, food preference, and extras.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('pulse')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap self-start ts-press"
              >
                ← Back to Trip Pulse
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 ts-soft-surface border rounded-xl px-4 py-3 text-xs">
              <div className="min-w-0">
                <span className="text-slate-500 uppercase tracking-wider text-[10px] font-semibold block">
                  Region Cost Index
                </span>
                <span className="font-medium text-slate-900 block truncate">
                  {estimate.benchmark.regionLabel}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-slate-500 uppercase tracking-wider text-[10px] font-semibold block">
                  Trip Path &amp; Mode
                </span>
                <span
                  className="font-medium text-slate-900 block truncate"
                  title={`${estimate.benchmark.pathSummary} · ${estimate.benchmark.modeLabel}`}
                >
                  {estimate.benchmark.pathSummary} · {estimate.benchmark.modeLabel}
                </span>
              </div>
              <div className="min-w-0 md:text-right">
                <span className="text-slate-500 uppercase tracking-wider text-[10px] font-semibold block">
                  Baseline Benchmark
                </span>
                <span className="font-mono tabular-nums font-semibold ts-accent-text block truncate">
                  Stay {fmt(estimate.benchmark.stayRatesPerNightBase.standard)}/N · Veg {fmt(estimate.benchmark.foodRatesPerDayBase.veg)}/D
                </span>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                  <th className="pb-2.5 font-medium">Traveler</th>
                  <th className="pb-2.5 font-medium">Stay Luxury Tier</th>
                  <th className="pb-2.5 font-medium">Food Preference</th>
                  <th className="pb-2.5 font-medium text-right">Stay</th>
                  <th className="pb-2.5 font-medium text-right">Food</th>
                  <th className="pb-2.5 font-medium text-right">Extras ({trip.baseCurrency})</th>
                  <th className="pb-2.5 font-medium text-right">Estimated Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {estimate.memberEstimates.map((row) => {
                  const member = members.find((m) => m.id === row.memberId);
                  return (
                    <tr key={row.memberId} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pr-3 font-medium text-slate-900 whitespace-nowrap">
                        <div>{row.memberName}</div>
                        {(row.days < estimate.days || (member && !member.isActive)) && (
                          <div className="text-[11px] font-normal text-amber-700 font-mono tabular-nums">
                            {row.days === 0
                              ? 'Outside trip dates'
                              : `${member && !member.isActive ? 'Left · ' : ''}Prorated: ${row.nights}N / ${row.days}D`}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <select
                          aria-label={`Stay luxury tier for ${row.memberName}`}
                          value={row.luxuryTier}
                          onChange={(e) =>
                            onUpdateMemberPreference(row.memberId, {
                              luxuryTier: e.target.value as LuxuryTier,
                            })
                          }
                          className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg ts-input"
                        >
                          {(Object.keys(LUXURY_TIER_LABELS) as LuxuryTier[]).map((tier) => (
                            <option key={tier} value={tier}>
                              {LUXURY_TIER_LABELS[tier]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 pr-3">
                        <select
                          aria-label={`Food preference for ${row.memberName}`}
                          value={row.foodPreference}
                          onChange={(e) =>
                            onUpdateMemberPreference(row.memberId, {
                              foodPreference: e.target.value as FoodPreference,
                            })
                          }
                          className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg ts-input"
                        >
                          {(Object.keys(FOOD_PREFERENCE_LABELS) as FoodPreference[]).map((pref) => (
                            <option key={pref} value={pref}>
                              {FOOD_PREFERENCE_LABELS[pref]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700">
                        <div>{fmt(row.stayCost)}</div>
                        <div className="text-[11px] text-slate-400">
                          {row.nights} {row.nights === 1 ? 'night' : 'nights'} · {fmt(row.stayRatePerNight)}/N
                        </div>
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700">
                        <div>{fmt(row.foodCost)}</div>
                        <div className="text-[11px] text-slate-400">
                          {row.days} {row.days === 1 ? 'day' : 'days'} · {fmt(row.foodRatePerDay)}/D
                        </div>
                      </td>
                      <td className="py-3 px-2 text-right">
                        <input
                          aria-label={`Extra budget requirements for ${row.memberName}`}
                          type="number"
                          min={0}
                          step={100}
                          value={member?.extraCost ?? row.extraCost}
                          onChange={(e) =>
                            onUpdateMemberPreference(row.memberId, {
                              extraCost: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-24 px-2 py-1 text-right text-xs font-mono tabular-nums border border-slate-300 rounded-lg ts-input"
                        />
                      </td>
                      <td className="py-3 pl-2 text-right font-mono tabular-nums font-bold text-slate-900">
                        {fmt(row.totalEstimated)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50/80">
                  <td colSpan={6} className="py-3 px-3 text-xs font-semibold text-slate-700">
                    Total Group Estimated Budget
                  </td>
                  <td className="py-3 pl-2 pr-1 text-right font-mono tabular-nums text-sm font-bold ts-accent-text">
                    {fmt(estimate.groupTotalEstimated)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {/* Sub-tab 3: Daily Trip Weather Forecast & Google Calendar Sync */}
      {subTab === 'weather' && (
        <div key="weather" className="space-y-6 tab-panel-enter">
          <TripWeatherForecast
            weatherState={weatherState}
            hasMapsApiKey={hasMapsApiKey}
            todayDateKey={liveClock.todayDateKey}
            onRefresh={onRefreshWeather}
          />
          <CalendarSyncPanel
            trip={trip}
            stops={stops}
            isClosed={trip.status === 'closed'}
            calendarToken={calendarToken}
            activeTimeZone={activeTimeZone}
            onConnectCalendar={onConnectCalendar}
            onCalendarTokenExpired={onCalendarTokenExpired}
            onTimeZoneSynced={onTimeZoneSynced}
            onSaveStops={onSaveStops}
            compact
          />
        </div>
      )}
    </div>
  );
}
