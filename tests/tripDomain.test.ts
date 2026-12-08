import test from 'node:test';
import assert from 'node:assert/strict';
import {
  convertCurrency,
  formatMoney,
  getCurrencyInfo,
  getExchangeRate,
  roundCurrency,
  toMinorUnits,
} from '../src/lib/currency';
import {
  clampDateToTripRange,
  computeTripDateProgress,
  getLiveClockSnapshot,
} from '../src/lib/dateProgress';
import { buildTripDayWeatherPlans } from '../src/lib/weatherSchedule';
import { resolveWeatherTheme } from '../src/lib/weatherTheme';
import {
  addDaysYmd,
  buildNewSandboxBundle,
  canDeleteTrip,
  formatAppErrorMessage,
  makeJoinCode,
  makeSafeId,
  shortPlaceName,
} from '../src/lib/tripHelpers';
import { TripWeatherState } from '../src/components/TripWeatherLoader';
import { Trip, TripStop } from '../src/types/trip';

const baseTrip: Trip = {
  id: 'trip_alpha',
  name: 'Himachal Loop',
  origin: 'Delhi, India',
  destination: 'Manali, Himachal Pradesh, India',
  startDate: '2026-12-10',
  endDate: '2026-12-13',
  baseCurrency: 'INR',
  status: 'active',
  joinCode: 'TRPHIM01',
  ownerId: 'owner_1',
  memberUids: ['owner_1', 'member_2'],
};

const sampleStops: TripStop[] = [
  {
    id: 'stop_origin',
    tripId: 'trip_alpha',
    order: 0,
    name: 'Delhi Departure',
    location: 'Delhi, India',
    stopType: 'origin',
    travelMode: 'car',
    arrivalTime: '2026-12-10T06:00',
    departureTime: '2026-12-10T07:00',
    stayDurationMinutes: 60,
    notes: '',
  },
  {
    id: 'stop_wash',
    tripId: 'trip_alpha',
    order: 1,
    name: 'Highway Restroom',
    location: 'Karnal, Haryana, India',
    stopType: 'washroom',
    travelMode: 'car',
    arrivalTime: '2026-12-10T09:30',
    departureTime: '2026-12-10T09:45',
    stayDurationMinutes: 15,
    notes: '',
  },
  {
    id: 'stop_hotel',
    tripId: 'trip_alpha',
    order: 2,
    name: 'Pinecrest Resort',
    location: 'Kullu, Himachal Pradesh, India',
    stopType: 'hotel',
    travelMode: 'car',
    arrivalTime: '2026-12-11T14:00',
    departureTime: '2026-12-12T10:00',
    stayDurationMinutes: 1200,
    notes: '',
  },
  {
    id: 'stop_dest',
    tripId: 'trip_alpha',
    order: 3,
    name: 'Old Manali',
    location: 'Manali, Himachal Pradesh, India',
    stopType: 'destination',
    travelMode: 'car',
    arrivalTime: '2026-12-12T13:00',
    departureTime: '2026-12-13T18:00',
    stayDurationMinutes: 1740,
    notes: '',
  },
];

test('currency utilities handle zero-decimal, three-decimal, custom FX rates, and validation errors', () => {
  assert.equal(getCurrencyInfo('jpy').minorUnits, 0);
  assert.equal(getCurrencyInfo('KWD').minorUnits, 3);
  assert.equal(toMinorUnits(1234.6, 'JPY'), 1235);
  assert.equal(toMinorUnits(1.2346, 'KWD'), 1235);
  assert.equal(roundCurrency(199.999, 'VND'), 200);
  assert.equal(roundCurrency(1.2346, 'OMR'), 1.235);

  const customRates = { USD: 1, INR: 80, JPY: 160 };
  assert.equal(convertCurrency(1000, 'INR', 'JPY', customRates), 2000);
  assert.equal(getExchangeRate('INR', 'JPY', customRates), 2);
  assert.equal(getExchangeRate('USD', 'USD'), 1);

  assert.throws(() => convertCurrency(Number.NaN, 'USD', 'INR'), /finite number/);
  assert.throws(
    () => convertCurrency(100, 'USD', 'INR', { USD: 0, INR: 84 }),
    /Invalid exchange rate/
  );
  assert.ok(formatMoney(1500, 'JPY').includes('1,500'));
});

test('dateProgress computes upcoming, active (with activeStop/nextStop), and completed phases', () => {
  const upcomingNow = Date.UTC(2026, 11, 7, 10, 0);
  const upcoming = computeTripDateProgress(baseTrip, sampleStops, upcomingNow, 'UTC');
  assert.equal(upcoming.phase, 'upcoming');
  assert.equal(upcoming.daysUntilStart, 3);
  assert.equal(upcoming.progressPercent, 0);
  assert.equal(upcoming.activeStop, null);
  assert.equal(upcoming.nextStop?.id, 'stop_origin');

  // Inside Day 2 during Kullu hotel stay (2026-12-11T16:00Z)
  const activeNow = Date.UTC(2026, 11, 11, 16, 0);
  const active = computeTripDateProgress(baseTrip, sampleStops, activeNow, 'UTC');
  assert.equal(active.phase, 'active');
  assert.equal(active.currentDay, 2);
  assert.equal(active.daysPassed, 1);
  assert.equal(active.daysRemaining, 3);
  assert.equal(active.progressPercent, 25);
  assert.equal(active.activeStop?.id, 'stop_hotel');
  assert.equal(active.nextStop?.id, 'stop_dest');

  const completedNow = Date.UTC(2026, 11, 16, 9, 0);
  const completed = computeTripDateProgress(baseTrip, sampleStops, completedNow, 'UTC');
  assert.equal(completed.phase, 'completed');
  assert.equal(completed.daysSinceEnd, 3);
  assert.equal(completed.progressPercent, 100);
  assert.equal(completed.activeStop, null);
  assert.equal(completed.nextStop, null);

  assert.equal(clampDateToTripRange('2026-12-01', '2026-12-10', '2026-12-13'), '2026-12-10');
  assert.equal(clampDateToTripRange('2026-12-20', '2026-12-10', '2026-12-13'), '2026-12-13');
  assert.equal(clampDateToTripRange('2026-12-12', '2026-12-10', '2026-12-13'), '2026-12-12');

  const clock = getLiveClockSnapshot(activeNow, 'UTC');
  assert.equal(clock.todayDateKey, '2026-12-11');
  assert.equal(clock.localDateTimeInput, '2026-12-11T16:00');
});

test('weatherSchedule maps each trip day to highest-priority non-washroom stop', () => {
  const plans = buildTripDayWeatherPlans(baseTrip, sampleStops);
  assert.equal(plans.length, 4);
  assert.equal(plans[0].dateKey, '2026-12-10');
  assert.equal(plans[0].stopName, 'Delhi Departure');
  assert.equal(plans[1].dateKey, '2026-12-11');
  assert.equal(plans[1].stopName, 'Pinecrest Resort');
  // On 2026-12-12 both hotel (checkout 10:00) and destination (arrive 13:00) cover the date; destination outranks hotel
  assert.equal(plans[2].dateKey, '2026-12-12');
  assert.equal(plans[2].stopName, 'Old Manali');
  assert.equal(plans[3].dateKey, '2026-12-13');
  assert.equal(plans[3].stopName, 'Old Manali');
});

test('weatherTheme resolves distinct palettes from forecasts and location patterns', () => {
  const alpineFallback = resolveWeatherTheme(null, baseTrip, sampleStops, '2026-12-11');
  assert.equal(alpineFallback.id, 'alpine');

  const coastalTrip: Trip = { ...baseTrip, destination: 'Goa, India' };
  const coastalFallback = resolveWeatherTheme(null, coastalTrip, [], '2026-12-11');
  assert.equal(coastalFallback.id, 'coastal');

  const rainyState: TripWeatherState = {
    tripId: coastalTrip.id,
    loading: false,
    error: null,
    days: [
      {
        dayNumber: 1,
        dateKey: '2026-12-11',
        dateLabel: 'Fri, Dec 11',
        stopName: 'Baga Beach',
        locationQuery: 'Goa, India',
        shortLocation: 'Goa',
        resolvedLocationLabel: 'Goa',
        forecast: {
          dateKey: '2026-12-11',
          maxTempC: 26,
          minTempC: 21,
          feelsLikeMaxC: 27,
          feelsLikeMinC: 21,
          conditionText: 'Heavy Rain',
          conditionType: 'RAIN',
          iconUri: null,
          precipChancePercent: 85,
          precipType: 'rain',
          humidityPercent: 88,
          windKmh: 24,
          uvIndex: 2,
          sunriseIso: null,
          sunsetIso: null,
          source: 'open-meteo',
        },
      },
    ],
    byDate: {},
  };
  assert.equal(resolveWeatherTheme(rainyState, coastalTrip, [], '2026-12-11').id, 'rainy');

  const sunnyTrip: Trip = { ...baseTrip, destination: 'Jaipur, Rajasthan, India' };
  const sunnyState: TripWeatherState = {
    ...rainyState,
    days: [
      {
        ...rainyState.days[0],
        forecast: {
          ...rainyState.days[0].forecast!,
          maxTempC: 34,
          minTempC: 22,
          conditionText: 'Clear Sky',
          conditionType: 'CLEAR',
          precipChancePercent: 5,
        },
      },
    ],
  };
  assert.equal(resolveWeatherTheme(sunnyState, sunnyTrip, [], '2026-12-11').id, 'sunny');
});

test('tripHelpers safely format IDs, Firestore errors, deletion permissions, and sandbox bundles', () => {
  const safeId = makeSafeId('exp/bad');
  assert.match(safeId, /^[a-zA-Z0-9_-]+$/);
  const joinCode = makeJoinCode();
  assert.match(joinCode, /^TRP[A-Z2-9]{5}$/);

  assert.equal(shortPlaceName('Udaipur, Rajasthan, India'), 'Udaipur');
  assert.equal(addDaysYmd('2026-12-30', 3), '2027-01-02');

  assert.equal(canDeleteTrip(baseTrip, false), true);
  assert.equal(canDeleteTrip(baseTrip, true, 'owner_1', 'other@example.com'), true);
  assert.equal(canDeleteTrip(baseTrip, true, 'member_2', 'other@example.com'), false);
  assert.equal(
    canDeleteTrip(baseTrip, true, 'admin_uid', 'aanyadubey6506@gmail.com'),
    true
  );

  const firestoreJsonError = new Error(
    JSON.stringify({
      error: 'Missing or insufficient permissions.',
      operationType: 'update',
      path: 'trips/trip_alpha',
    })
  );
  assert.equal(
    formatAppErrorMessage(firestoreJsonError),
    'Missing or insufficient permissions. (during update)'
  );
  assert.equal(formatAppErrorMessage(new Error('{invalid-json')), '{invalid-json');
  assert.equal(formatAppErrorMessage(null, 'Default error'), 'Default error');

  const bundle = buildNewSandboxBundle({
    name: 'Spiti Escape',
    adminName: 'Aanya',
    origin: 'Shimla, India',
    destination: 'Kaza, India',
    startDate: '2026-12-20',
    endDate: '2026-12-25',
    baseCurrency: 'INR',
    adminGender: 'female',
  });
  assert.equal(bundle.trip.status, 'active');
  assert.equal(bundle.members.length, 1);
  assert.equal(bundle.members[0].role, 'admin');
  assert.equal(bundle.stops.length, 2);
  assert.equal(bundle.stops[0].stopType, 'origin');
  assert.equal(bundle.stops[1].stopType, 'destination');
});
