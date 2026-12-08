import { Calculator } from 'lucide-react';
import {
  EstimatedMemberBill,
  FoodPreference,
  LuxuryTier,
  Trip,
  TripMember,
  UpfrontBenchmarkProfile,
} from '../types/trip';
import { convertCurrency, formatMoney } from '../lib/currency';
import { FOOD_PREFERENCE_LABELS, LUXURY_TIER_LABELS } from '../lib/estimator';

interface UpfrontEstimatorPanelProps {
  trip: Trip;
  members: TripMember[];
  displayCurrency: string;
  customRates?: Record<string, number>;
  estimate: {
    nights: number;
    days: number;
    benchmark: UpfrontBenchmarkProfile;
    memberEstimates: EstimatedMemberBill[];
    groupTotalEstimated: number;
  };
  onUpdateMemberPreference: (
    memberId: string,
    patch: Partial<Pick<TripMember, 'luxuryTier' | 'foodPreference' | 'extraCost'>>
  ) => void;
  onBackToPulse: () => void;
}

export function UpfrontEstimatorPanel({
  trip,
  members,
  displayCurrency,
  customRates,
  estimate,
  onUpdateMemberPreference,
  onBackToPulse,
}: UpfrontEstimatorPanelProps) {
  const fmt = (amountInBase: number) => {
    const converted = convertCurrency(amountInBase, trip.baseCurrency, displayCurrency, customRates);
    return formatMoney(converted, displayCurrency);
  };

  return (
    <section
      key="estimator"
      className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5 ts-card tab-panel-enter"
    >
      <div className="border-b border-slate-200 pb-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Calculator className="w-5 h-5 ts-accent-text mt-0.5 shrink-0" aria-hidden="true" />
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
            onClick={onBackToPulse}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap self-start ts-press"
          >
            ← Back to Trip Pulse
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 ts-soft-surface border rounded-xl px-4 py-3 text-xs">
          <div className="min-w-0">
            <span className="text-slate-600 uppercase tracking-wider text-[10px] font-semibold block">
              Region Cost Index
            </span>
            <span className="font-medium text-slate-900 block truncate">
              {estimate.benchmark.regionLabel}
            </span>
          </div>
          <div className="min-w-0">
            <span className="text-slate-600 uppercase tracking-wider text-[10px] font-semibold block">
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
            <span className="text-slate-600 uppercase tracking-wider text-[10px] font-semibold block">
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
                    <div className="text-[11px] text-slate-600">
                      {row.nights} {row.nights === 1 ? 'night' : 'nights'} · {fmt(row.stayRatePerNight)}/N
                    </div>
                  </td>
                  <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700">
                    <div>{fmt(row.foodCost)}</div>
                    <div className="text-[11px] text-slate-600">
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
  );
}
