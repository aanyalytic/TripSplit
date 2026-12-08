import { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Lock, Unlock, X } from 'lucide-react';
import {
  CategorySpend,
  DaySpend,
  ExpenseCategory,
  MemberBalance,
  SettlementTransaction,
  Trip,
} from '../types/trip';
import { convertCurrency, formatMoney } from '../lib/currency';
import { formatAppErrorMessage } from '../lib/tripHelpers';
import { WeatherTheme } from '../lib/weatherTheme';

interface SettlementViewProps {
  trip: Trip;
  totalSpendBase: number;
  balances: MemberBalance[];
  settlements: SettlementTransaction[];
  categoryTotals: CategorySpend[];
  dayTotals: DaySpend[];
  isAdmin: boolean;
  displayCurrency: string;
  weatherTheme: WeatherTheme;
  customRates?: Record<string, number>;
  onToggleTripStatus: () => Promise<void>;
}

const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  stay: '#0F766E',
  food: '#D97706',
  transport: '#2563EB',
  activities: '#7C3AED',
  shopping: '#DB2777',
  other: '#64748B',
};

export function SettlementView({
  trip,
  totalSpendBase,
  balances,
  settlements,
  categoryTotals,
  dayTotals,
  isAdmin,
  displayCurrency,
  weatherTheme,
  customRates,
  onToggleTripStatus,
}: SettlementViewProps) {
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const fmt = (amountInBase: number) => {
    const converted = convertCurrency(amountInBase, trip.baseCurrency, displayCurrency, customRates);
    return formatMoney(converted, displayCurrency);
  };

  const perPersonAvg = balances.length > 0 ? totalSpendBase / balances.length : 0;
  const maxDayAmount = Math.max(1, ...dayTotals.map((d) => d.amount));
  const maxMemberAmount = Math.max(
    1,
    ...balances.flatMap((b) => [b.paid, b.consumed])
  );

  // Build SVG donut slices
  const donutSlices = (() => {
    const radius = 52;
    const circumference = 2 * Math.PI * radius;
    let cumulativeOffset = 0;
    return categoryTotals.map((cat) => {
      const fraction = totalSpendBase > 0 ? cat.amount / totalSpendBase : 0;
      const strokeLength = fraction * circumference;
      const slice = {
        ...cat,
        color: cat.category === 'stay' ? weatherTheme.accentHex : CATEGORY_COLORS[cat.category],
        strokeDasharray: `${strokeLength} ${circumference - strokeLength}`,
        strokeDashoffset: -cumulativeOffset,
      };
      cumulativeOffset += strokeLength;
      return slice;
    });
  })();

  const handleStatusClick = async () => {
    if (togglingStatus) return;
    setTogglingStatus(true);
    setStatusError(null);
    try {
      await onToggleTripStatus();
    } catch (err) {
      setStatusError(formatAppErrorMessage(err, 'Unable to update trip status.'));
    } finally {
      setTogglingStatus(false);
    }
  };

  return (
    <div className="space-y-6">
      {statusError && (
        <div
          role="alert"
          className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-2 text-xs text-red-800"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            {statusError}
          </span>
          <button
            type="button"
            aria-label="Dismiss settlement error"
            onClick={() => setStatusError(null)}
            className="text-red-700 hover:text-red-900 p-1"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Status Banner & Close/Reopen Trip CTA */}
      <div
        style={{ background: weatherTheme.heroGlowGradient }}
        className="border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ts-card"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span className={trip.status === 'closed' ? 'text-slate-900 font-semibold' : 'ts-accent-text font-semibold'}>
              {trip.status === 'closed' ? 'Trip Closed & Finalized' : 'Live Settlement Preview'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Greedy Minimum-Transaction Simplification</span>
          </div>
          <h2 className="text-lg font-semibold text-slate-900">
            Group Balances &amp; Final Settlement Report
          </h2>
          <p className="text-xs text-slate-600">
            Total Cost: <span className="font-mono tabular-nums font-semibold text-slate-900">{fmt(totalSpendBase)}</span> · Per-Person Average:{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-900">{fmt(perPersonAvg)}</span>
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            disabled={togglingStatus}
            onClick={() => void handleStatusClick()}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors min-h-[42px] shrink-0 ts-press disabled:opacity-60 ${
              trip.status === 'active'
                ? 'bg-slate-900 hover:bg-slate-800 text-white'
                : 'bg-white border border-slate-300 hover:bg-slate-50 text-slate-800'
            }`}
          >
            {trip.status === 'active' ? (
              <>
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                {togglingStatus ? 'Closing...' : 'Close Trip & Finalize Settlement'}
              </>
            ) : (
              <>
                <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                {togglingStatus ? 'Reopening...' : 'Reopen Trip for Edits'}
              </>
            )}
          </button>
        )}
      </div>

      {/* Simplified Settlement Plan + Net Balances */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 ts-card">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Minimal Settlement Payments
            </h3>
            <p className="text-xs text-slate-500">
              {settlements.length} {settlements.length === 1 ? 'payment' : 'payments'} required to settle all group balances
            </p>
          </div>

          {settlements.length === 0 ? (
            <div className="py-8 text-center space-y-2 border border-dashed border-slate-200 rounded-lg">
              <CheckCircle2 className="w-7 h-7 text-green-700 mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-900">Everyone is settled up</p>
              <p className="text-xs text-slate-500">No pending transfers between members.</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {settlements.map((tx) => (
                <li
                  key={tx.id}
                  className="py-3.5 px-2 -mx-2 rounded-lg hover:bg-slate-50/80 transition-colors flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2 text-sm min-w-0">
                    <span className="font-semibold text-slate-900 truncate">{tx.fromName}</span>
                    <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                    <span className="sr-only">pays</span>
                    <span className="font-semibold ts-accent-text truncate">{tx.toName}</span>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                      {fmt(tx.amount)}
                    </div>
                    {displayCurrency !== trip.baseCurrency && (
                      <div className="text-xs font-mono tabular-nums text-slate-500">
                        {formatMoney(tx.amount, trip.baseCurrency)}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Paid vs Consumed Comparison Chart */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4 ts-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Paid vs. Consumed by Member</h3>
              <p className="text-xs text-slate-500">Comparing out-of-pocket payments against actual share consumed</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600" aria-hidden="true">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded-sm inline-block"
                  style={{ backgroundColor: weatherTheme.accentHex }}
                />{' '}
                Paid
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-slate-400 inline-block" /> Consumed
              </span>
            </div>
          </div>

          <div className="space-y-4 pt-1">
            {balances.map((b) => {
              const paidPct = Math.min(100, (b.paid / maxMemberAmount) * 100);
              const consumedPct = Math.min(100, (b.consumed / maxMemberAmount) * 100);
              return (
                <div key={b.memberId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">{b.memberName}</span>
                    <span className="font-mono tabular-nums text-slate-600">
                      Paid {fmt(b.paid)} · Share {fmt(b.consumed)}
                    </span>
                  </div>
                  <div
                    role="img"
                    aria-label={`${b.memberName} paid ${fmt(b.paid)} and consumed ${fmt(b.consumed)}`}
                    className="space-y-1"
                  >
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${paidPct}%`,
                          backgroundColor: weatherTheme.accentHex,
                        }}
                      />
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-slate-400 rounded-full transition-all duration-500"
                        style={{ width: `${consumedPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Category-wise & Day-wise Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Category Donut Chart */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 ts-card">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Category-Wise Spend</h3>
            <p className="text-xs text-slate-500">Breakdown across stay, food, transport, and activities</p>
          </div>

          {categoryTotals.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No expenses recorded yet.</p>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-6">
              <svg
                role="img"
                viewBox="0 0 140 140"
                className="w-36 h-36 shrink-0 -rotate-90"
                aria-label={`Category spend chart totaling ${fmt(totalSpendBase)}`}
              >
                <circle
                  cx="70"
                  cy="70"
                  r="52"
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth="18"
                />
                {donutSlices.map((slice) => (
                  <circle
                    key={slice.category}
                    cx="70"
                    cy="70"
                    r="52"
                    fill="none"
                    stroke={slice.color}
                    strokeWidth="18"
                    strokeDasharray={slice.strokeDasharray}
                    strokeDashoffset={slice.strokeDashoffset}
                    className="transition-all duration-500"
                  />
                ))}
              </svg>

              <ul className="w-full space-y-2 text-xs">
                {donutSlices.map((cat) => (
                  <li key={cat.category} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="text-slate-700 truncate">{cat.label}</span>
                    </div>
                    <span className="font-mono tabular-nums font-medium text-slate-900 shrink-0">
                      {fmt(cat.amount)} ({cat.percentage}%)
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Day-wise Bar Chart */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4 ts-card">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Day-Wise Spend</h3>
            <p className="text-xs text-slate-500">Chronological daily expenditure across the trip</p>
          </div>

          {dayTotals.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No daily expense history yet.</p>
          ) : (
            <div className="space-y-3 pt-1">
              {dayTotals.map((day) => {
                const widthPct = Math.max(4, Math.min(100, (day.amount / maxDayAmount) * 100));
                return (
                  <div
                    key={day.date}
                    className="grid grid-cols-12 items-center gap-3 text-xs hover:bg-slate-50/80 px-1.5 py-1 -mx-1.5 rounded-lg transition-colors"
                  >
                    <div className="col-span-3 sm:col-span-2 font-mono tabular-nums text-slate-600">
                      {day.label}
                    </div>
                    <div
                      role="img"
                      aria-label={`${day.label} spend ${fmt(day.amount)}`}
                      className="col-span-6 sm:col-span-7 h-5 bg-slate-100 rounded overflow-hidden"
                    >
                      <div
                        className="h-full rounded transition-all duration-500"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: weatherTheme.accentHex,
                        }}
                      />
                    </div>
                    <div className="col-span-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {fmt(day.amount)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
