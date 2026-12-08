import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AccessibleModal } from '../src/components/AccessibleModal';
import { TopBar } from '../src/components/TopBar';
import { SettlementView } from '../src/components/SettlementView';
import { TripStatusModal } from '../src/components/TripStatusModal';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { UpfrontEstimatorPanel } from '../src/components/UpfrontEstimatorPanel';
import { resolveWeatherTheme } from '../src/lib/weatherTheme';
import { estimateUpfrontBills } from '../src/lib/estimator';
import { Trip, TripMember } from '../src/types/trip';

const sampleTrip: Trip = {
  id: 'trip_ui_1',
  name: 'Goa Monsoon Escape',
  origin: 'Mumbai, India',
  destination: 'Goa, India',
  startDate: '2026-12-10',
  endDate: '2026-12-14',
  baseCurrency: 'INR',
  status: 'active',
  joinCode: 'TRPGOA12',
  ownerId: 'uid_1',
  memberUids: ['uid_1'],
};

const sampleMembers: TripMember[] = [
  {
    id: 'mem_1',
    tripId: 'trip_ui_1',
    name: 'Aanya',
    role: 'admin',
    gender: 'female',
    joinedAt: '2026-12-10T08:00',
    leftAt: '',
    isActive: true,
    linkedUid: 'uid_1',
    luxuryTier: 'standard',
    foodPreference: 'veg',
    extraCost: 0,
  },
  {
    id: 'mem_2',
    tripId: 'trip_ui_1',
    name: 'Rohan',
    role: 'member',
    gender: 'male',
    joinedAt: '2026-12-10T08:00',
    leftAt: '',
    isActive: true,
    linkedUid: 'uid_2',
    luxuryTier: 'luxury',
    foodPreference: 'non-veg',
    extraCost: 500,
  },
];

const noop = () => undefined;
const asyncNoop = async () => undefined;

test('AccessibleModal renders proper ARIA dialog semantics when open and omits markup when closed', () => {
  const closedHtml = renderToStaticMarkup(
    React.createElement(AccessibleModal, {
      open: false,
      onClose: noop,
      labelledBy: 'test-modal-title',
      children: React.createElement('h3', { id: 'test-modal-title' }, 'Hidden Modal'),
    })
  );
  assert.equal(closedHtml, '');

  const openHtml = renderToStaticMarkup(
    React.createElement(AccessibleModal, {
      open: true,
      onClose: noop,
      labelledBy: 'test-modal-title',
      children: React.createElement('h3', { id: 'test-modal-title' }, 'Accessible Title'),
    })
  );
  assert.match(openHtml, /role="dialog"/);
  assert.match(openHtml, /aria-modal="true"/);
  assert.match(openHtml, /aria-labelledby="test-modal-title"/);
  assert.match(openHtml, /tabindex="-1"/i);
});

test('TopBar renders navigation landmarks, aria-current page state, and hidden decorative icons', () => {
  const html = renderToStaticMarkup(
    React.createElement(TopBar, {
      activeTab: 'expenses',
      onSelectTab: noop,
      onGoHome: noop,
      user: null,
      authLoading: false,
      onSignIn: noop,
      onNewTrip: noop,
    })
  );
  assert.match(html, /aria-label="Primary sections"/);
  assert.match(html, /aria-label="Mobile sections"/);
  assert.match(html, /aria-current="page"/);
  assert.match(html, /Sign in with Google/);
});

test('SettlementView renders accessible chart role, screen-reader connector, and balance headings', () => {
  const theme = resolveWeatherTheme(null, sampleTrip, [], '2026-12-10');
  const html = renderToStaticMarkup(
    React.createElement(SettlementView, {
      trip: sampleTrip,
      totalSpendBase: 4000,
      balances: [
        {
          memberId: 'mem_1',
          memberName: 'Aanya',
          gender: 'female',
          role: 'admin',
          isActive: true,
          paid: 4000,
          consumed: 2000,
          netBalance: 2000,
        },
        {
          memberId: 'mem_2',
          memberName: 'Rohan',
          gender: 'male',
          role: 'member',
          isActive: true,
          paid: 0,
          consumed: 2000,
          netBalance: -2000,
        },
      ],
      settlements: [
        {
          id: 'settle_1',
          fromMemberId: 'mem_2',
          fromName: 'Rohan',
          toMemberId: 'mem_1',
          toName: 'Aanya',
          amount: 2000,
          currency: 'INR',
        },
      ],
      categoryTotals: [{ category: 'stay', label: 'Stay', amount: 4000, percentage: 100 }],
      dayTotals: [{ date: '2026-12-10', label: 'Dec 10', amount: 4000 }],
      isAdmin: true,
      displayCurrency: 'INR',
      weatherTheme: theme,
      onToggleTripStatus: asyncNoop,
    })
  );

  assert.match(html, /role="img"/);
  assert.match(html, /Category spend chart totaling/);
  assert.match(html, /Aanya paid .* consumed/);
  assert.match(html, /Dec 10 spend/);
  assert.match(html, /class="sr-only">pays<\/span>/);
  assert.match(html, /Rohan/);
  assert.match(html, /Aanya/);
  assert.match(html, /Close Trip &amp; Finalize Settlement/);
});

test('TripStatusModal and UpfrontEstimatorPanel expose accessible controls and form labels', () => {
  const statusHtml = renderToStaticMarkup(
    React.createElement(TripStatusModal, {
      open: true,
      trip: sampleTrip,
      onClose: noop,
      onConfirmToggle: asyncNoop,
      onAfterCloseTrip: noop,
    })
  );
  assert.match(statusHtml, /role="dialog"/);
  assert.match(statusHtml, /Close Trip &amp; Finalize Settlement\?/);

  const estimate = estimateUpfrontBills({
    members: sampleMembers,
    startDate: sampleTrip.startDate,
    endDate: sampleTrip.endDate,
    baseCurrency: sampleTrip.baseCurrency,
    origin: sampleTrip.origin,
    destination: sampleTrip.destination,
  });

  const estimatorHtml = renderToStaticMarkup(
    React.createElement(UpfrontEstimatorPanel, {
      trip: sampleTrip,
      members: sampleMembers,
      displayCurrency: 'INR',
      estimate,
      onUpdateMemberPreference: noop,
      onBackToPulse: noop,
    })
  );
  assert.match(estimatorHtml, /aria-label="Stay luxury tier for Aanya"/);
  assert.match(estimatorHtml, /aria-label="Food preference for Rohan"/);
  assert.match(estimatorHtml, /aria-label="Extra budget requirements for Aanya"/);
});

test('ErrorBoundary renders alert fallback with single h1 when error state is derived', () => {
  const derived = ErrorBoundary.getDerivedStateFromError(new Error('Unexpected failure'));
  assert.equal(derived.hasError, true);
  assert.equal(derived.message, 'Unexpected failure');

  const boundary = new ErrorBoundary({ children: React.createElement('div', null, 'OK') });
  boundary.state = derived;
  const html = renderToStaticMarkup(boundary.render() as React.ReactElement);
  assert.match(html, /role="alert"/);
  assert.match(html, /<h1[^>]*>Something went wrong<\/h1>/);
  assert.match(html, /Reload Application/);
});
