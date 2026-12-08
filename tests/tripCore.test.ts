import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateEqualSplit,
  calculateExactSplit,
  calculatePercentageSplit,
  computeTripAnalytics,
  getEligibleMembersForExpense,
} from '../src/lib/splitEngine';
import {
  addStopToRoute,
  insertStopBetween,
  reorderStops,
  validateStopTimeline,
} from '../src/lib/routeEngine';
import { convertCurrency, roundCurrency } from '../src/lib/currency';
import { estimateUpfrontBills } from '../src/lib/estimator';
import { TripExpense, TripMember, TripStop } from '../src/types/trip';

const sampleMembers: TripMember[] = [
  {
    id: 'm1',
    tripId: 't1',
    name: 'Aman',
    role: 'admin',
    gender: 'male',
    joinedAt: '2026-12-10T08:00',
    leftAt: '',
    isActive: true,
    linkedUid: 'u1',
    luxuryTier: 'standard',
    foodPreference: 'veg',
    extraCost: 0,
  },
  {
    id: 'm2',
    tripId: 't1',
    name: 'Diya',
    role: 'member',
    gender: 'female',
    joinedAt: '2026-12-12T08:00',
    leftAt: '',
    isActive: true,
    linkedUid: 'u2',
    luxuryTier: 'luxury',
    foodPreference: 'vegan',
    extraCost: 500,
  },
  {
    id: 'm3',
    tripId: 't1',
    name: 'Kabir',
    role: 'member',
    gender: 'male',
    joinedAt: '2026-12-10T08:00',
    leftAt: '2026-12-13T18:00',
    isActive: false,
    linkedUid: 'u3',
    luxuryTier: 'budget',
    foodPreference: 'non-veg',
    extraCost: 0,
  },
];

test('equal split conserves minor units across indivisible totals', () => {
  const splits = calculateEqualSplit(100, ['m1', 'm2', 'm3'], 'INR');
  assert.equal(splits.length, 3);
  assert.deepEqual(
    splits.map((s) => s.amount),
    [33.34, 33.33, 33.33]
  );
  const sum = roundCurrency(
    splits.reduce((acc, s) => acc + s.amount, 0),
    'INR'
  );
  assert.equal(sum, 100);
});

test('exact split rejects mismatched totals and accepts exact sums', () => {
  assert.throws(
    () => calculateExactSplit(500, { m1: 200, m2: 250 }, ['m1', 'm2'], 'INR'),
    /Exact split amounts sum/
  );
  const valid = calculateExactSplit(500, { m1: 200, m2: 300 }, ['m1', 'm2'], 'INR');
  assert.equal(valid[0].amount, 200);
  assert.equal(valid[1].amount, 300);
});

test('percentage split allocates remainders deterministically to sum exactly', () => {
  const splits = calculatePercentageSplit(
    100,
    { m1: 33.33, m2: 33.33, m3: 33.34 },
    ['m1', 'm2', 'm3'],
    'USD'
  );
  const total = roundCurrency(
    splits.reduce((acc, s) => acc + s.amount, 0),
    'USD'
  );
  assert.equal(total, 100);
});

test('late-joiner and early-exit filtering respects expense dates and upfront override', () => {
  const day11 = getEligibleMembersForExpense(sampleMembers, '2026-12-11', false);
  assert.deepEqual(
    day11.map((m) => m.id),
    ['m1', 'm3']
  );

  const day14 = getEligibleMembersForExpense(sampleMembers, '2026-12-14', false);
  assert.deepEqual(
    day14.map((m) => m.id),
    ['m1', 'm2']
  );

  const upfront = getEligibleMembersForExpense(sampleMembers, '2026-12-14', true);
  assert.deepEqual(
    upfront.map((m) => m.id),
    ['m1', 'm2']
  );
});

test('analytics and greedy debt simplification settle multi-currency expenses cleanly', () => {
  const expenses: TripExpense[] = [
    {
      id: 'e1',
      tripId: 't1',
      title: 'Hotel',
      amount: 3000,
      currency: 'INR',
      amountInBase: 3000,
      category: 'stay',
      date: '2026-12-12',
      paidByMemberId: 'm1',
      splitType: 'equal',
      isUpfront: false,
      includedMemberIds: ['m1', 'm2', 'm3'],
      splits: calculateEqualSplit(3000, ['m1', 'm2', 'm3'], 'INR'),
      notes: '',
      createdByUid: 'u1',
    },
    {
      id: 'e2',
      tripId: 't1',
      title: 'Airport Cab',
      amount: 20,
      currency: 'USD',
      amountInBase: convertCurrency(20, 'USD', 'INR'),
      category: 'transport',
      date: '2026-12-12',
      paidByMemberId: 'm2',
      splitType: 'equal',
      isUpfront: false,
      includedMemberIds: ['m1', 'm2'],
      splits: calculateEqualSplit(20, ['m1', 'm2'], 'USD'),
      notes: '',
      createdByUid: 'u2',
    },
  ];

  const analytics = computeTripAnalytics(sampleMembers, expenses, 'INR');
  const netSum = roundCurrency(
    analytics.balances.reduce((acc, b) => acc + b.netBalance, 0),
    'INR'
  );
  assert.equal(netSum, 0);
  assert.ok(analytics.settlements.length <= sampleMembers.length - 1);
});

test('route engine validates sequential timelines, inserts between stops, and reorders', () => {
  const stopA: TripStop = {
    id: 's1',
    tripId: 't1',
    order: 0,
    name: 'Origin',
    location: 'Delhi, India',
    stopType: 'origin',
    travelMode: 'car',
    arrivalTime: '2026-12-10T08:00',
    departureTime: '2026-12-10T09:00',
    stayDurationMinutes: 60,
    notes: '',
  };
  const stopC: TripStop = {
    id: 's3',
    tripId: 't1',
    order: 1,
    name: 'Destination',
    location: 'Jaipur, India',
    stopType: 'destination',
    travelMode: 'car',
    arrivalTime: '2026-12-10T14:00',
    departureTime: '2026-12-10T18:00',
    stayDurationMinutes: 240,
    notes: '',
  };
  const stopB: TripStop = {
    id: 's2',
    tripId: 't1',
    order: 0,
    name: 'Midway Halt',
    location: 'Neemrana, India',
    stopType: 'restaurant',
    travelMode: 'car',
    arrivalTime: '2026-12-10T11:00',
    departureTime: '2026-12-10T12:00',
    stayDurationMinutes: 60,
    notes: '',
  };

  let route = addStopToRoute([stopA], stopC);
  route = insertStopBetween(route, 0, stopB);
  assert.deepEqual(
    route.map((s) => s.id),
    ['s1', 's2', 's3']
  );

  const validResult = validateStopTimeline(route);
  assert.equal(validResult.valid, true);
  assert.equal(validResult.totalStayMinutes, 360);
  assert.equal(validResult.totalTravelMinutes, 240);

  const swapped = reorderStops(route, 1, 2);
  const invalidResult = validateStopTimeline(swapped);
  assert.equal(invalidResult.valid, false);
  assert.ok(invalidResult.errors.length > 0);
});

test('upfront estimator prorates stay nights and food days per member schedule', () => {
  const result = estimateUpfrontBills({
    members: sampleMembers,
    startDate: '2026-12-10',
    endDate: '2026-12-15',
    baseCurrency: 'INR',
    origin: 'Delhi',
    destination: 'Jaipur',
  });

  assert.equal(result.nights, 5);
  assert.equal(result.days, 6);
  const aman = result.memberEstimates.find((e) => e.memberId === 'm1');
  const diya = result.memberEstimates.find((e) => e.memberId === 'm2');
  const kabir = result.memberEstimates.find((e) => e.memberId === 'm3');
  assert.equal(aman?.nights, 5);
  assert.equal(diya?.nights, 3);
  assert.equal(kabir?.nights, 3);
  assert.ok(result.groupTotalEstimated > 0);
});
