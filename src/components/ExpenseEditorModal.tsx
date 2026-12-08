import { FormEvent } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import {
  ExpenseCategory,
  SplitEntry,
  SplitType,
  Trip,
  TripMember,
} from '../types/trip';
import {
  convertCurrency,
  formatMoney,
  getExchangeRate,
  WORLD_CURRENCIES,
} from '../lib/currency';
import { isMemberEligibleOnDate } from '../lib/splitEngine';
import { AccessibleModal } from './AccessibleModal';

export const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  stay: 'Stay',
  food: 'Food',
  transport: 'Transport',
  activities: 'Activities',
  shopping: 'Shopping',
  other: 'Other',
};

interface ExpenseEditorModalProps {
  open: boolean;
  editingId: string | null;
  trip: Trip;
  members: TripMember[];
  isAdmin: boolean;
  customRates?: Record<string, number>;
  saving: boolean;
  formError: string | null;
  title: string;
  setTitle: (val: string) => void;
  amountStr: string;
  setAmountStr: (val: string) => void;
  currency: string;
  setCurrency: (val: string) => void;
  category: ExpenseCategory;
  setCategory: (val: ExpenseCategory) => void;
  date: string;
  paidByMemberId: string;
  setPaidByMemberId: (val: string) => void;
  splitType: SplitType;
  setSplitType: (val: SplitType) => void;
  isUpfront: boolean;
  includedIds: string[];
  exactInputs: Record<string, string>;
  setExactInputs: (val: Record<string, string>) => void;
  pctInputs: Record<string, string>;
  setPctInputs: (val: Record<string, string>) => void;
  initPercentages: (ids: string[]) => Record<string, string>;
  notes: string;
  setNotes: (val: string) => void;
  splitPreview: { splits: SplitEntry[]; error: string | null };
  onDateOrUpfrontChange: (nextDate: string, nextUpfront: boolean) => void;
  onToggleMember: (memberId: string, eligible: boolean) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => Promise<void>;
}

export function ExpenseEditorModal({
  open,
  editingId,
  trip,
  members,
  isAdmin,
  customRates,
  saving,
  formError,
  title,
  setTitle,
  amountStr,
  setAmountStr,
  currency,
  setCurrency,
  category,
  setCategory,
  date,
  paidByMemberId,
  setPaidByMemberId,
  splitType,
  setSplitType,
  isUpfront,
  includedIds,
  exactInputs,
  setExactInputs,
  pctInputs,
  setPctInputs,
  initPercentages,
  notes,
  setNotes,
  splitPreview,
  onDateOrUpfrontChange,
  onToggleMember,
  onClose,
  onSubmit,
}: ExpenseEditorModalProps) {
  const parsedAmount = Number(amountStr);

  return (
    <AccessibleModal
      open={open}
      onClose={onClose}
      labelledBy="expense-modal-title"
      maxWidthClass="max-w-2xl"
    >
      <div className="flex items-center justify-between">
        <h3 id="expense-modal-title" className="text-lg font-semibold text-slate-900">
          {editingId ? 'Edit Expense' : 'Record Shared Expense'}
        </h3>
        <button
          type="button"
          aria-label="Close expense modal"
          onClick={onClose}
          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg ts-press"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {formError && (
        <div
          role="alert"
          className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label htmlFor="expense-title" className="block text-xs font-medium text-slate-700 mb-1">
              Title
            </label>
            <input
              id="expense-title"
              type="text"
              required
              maxLength={140}
              placeholder="e.g., Jaipur Dinner, Train Tickets, Hotel Booking"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input"
            />
          </div>

          <div>
            <label htmlFor="expense-amount" className="block text-xs font-medium text-slate-700 mb-1">
              Amount
            </label>
            <input
              id="expense-amount"
              type="number"
              required
              min="0.01"
              step="0.01"
              placeholder="0.00"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg ts-input"
            />
          </div>

          <div>
            <label htmlFor="expense-currency" className="block text-xs font-medium text-slate-700 mb-1">
              Currency
            </label>
            <select
              id="expense-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white ts-input"
            >
              {WORLD_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name} ({c.symbol})
                </option>
              ))}
            </select>
          </div>

          {currency !== trip.baseCurrency && Number.isFinite(parsedAmount) && parsedAmount > 0 && (
            <div className="sm:col-span-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono tabular-nums">
              Deterministic FX conversion (1 {currency} ={' '}
              {getExchangeRate(currency, trip.baseCurrency, customRates).toFixed(4)}{' '}
              {trip.baseCurrency}):{' '}
              <span className="font-semibold text-slate-900">
                {formatMoney(
                  convertCurrency(parsedAmount, currency, trip.baseCurrency, customRates),
                  trip.baseCurrency
                )}
              </span>
            </div>
          )}

          <div>
            <label htmlFor="expense-category" className="block text-xs font-medium text-slate-700 mb-1">
              Category
            </label>
            <select
              id="expense-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white ts-input"
            >
              {(Object.keys(CATEGORY_LABELS) as ExpenseCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="expense-date" className="block text-xs font-medium text-slate-700 mb-1">
              Expense Date
            </label>
            <input
              id="expense-date"
              type="date"
              required
              value={date}
              onChange={(e) => onDateOrUpfrontChange(e.target.value, isUpfront)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg ts-input"
            />
          </div>

          <div>
            <label htmlFor="expense-paid-by" className="block text-xs font-medium text-slate-700 mb-1">
              Paid By (Single Payer)
            </label>
            <select
              id="expense-paid-by"
              value={paidByMemberId}
              onChange={(e) => setPaidByMemberId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white ts-input"
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {m.isActive ? '' : '(Left trip)'}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isUpfront}
                onChange={(e) => onDateOrUpfrontChange(date, e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              Upfront / Fixed Cost (custom participants)
            </label>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">Split Method</span>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['equal', 'exact', 'percentage'] as SplitType[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  aria-pressed={splitType === st}
                  onClick={() => {
                    setSplitType(st);
                    if (st === 'percentage' && Object.keys(pctInputs).length === 0) {
                      setPctInputs(initPercentages(includedIds));
                    }
                  }}
                  className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                    splitType === st
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {members.map((m) => {
              const eligible = isMemberEligibleOnDate(m, date, isUpfront);
              const checked = includedIds.includes(m.id);
              const computedEntry = splitPreview.splits.find((s) => s.memberId === m.id);
              return (
                <div
                  key={m.id}
                  className={`p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    !eligible ? 'bg-slate-50/80' : ''
                  }`}
                >
                  <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!eligible && !isAdmin}
                      onChange={() => onToggleMember(m.id, eligible)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    <div>
                      <span className="font-medium text-slate-900">{m.name}</span>
                      {!eligible && (
                        <span className="ml-2 text-xs text-amber-700">
                          Excluded by date ({!m.isActive && m.leftAt ? `left ${m.leftAt.slice(0, 10)}` : `joined ${m.joinedAt.slice(0, 10)}`})
                          {isAdmin ? ' · Admin can override' : ''}
                        </span>
                      )}
                    </div>
                  </label>

                  {checked && (
                    <div className="flex items-center gap-3 shrink-0">
                      {splitType === 'exact' && (
                        <input
                          type="number"
                          aria-label={`Exact amount for ${m.name}`}
                          min="0"
                          step="0.01"
                          placeholder="0.00"
                          value={exactInputs[m.id] ?? ''}
                          onChange={(e) =>
                            setExactInputs({ ...exactInputs, [m.id]: e.target.value })
                          }
                          className="w-28 px-2.5 py-1 text-right text-xs font-mono tabular-nums border border-slate-300 rounded-lg"
                        />
                      )}
                      {splitType === 'percentage' && (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            aria-label={`Percentage share for ${m.name}`}
                            min="0"
                            max="100"
                            step="0.01"
                            value={pctInputs[m.id] ?? ''}
                            onChange={(e) =>
                              setPctInputs({ ...pctInputs, [m.id]: e.target.value })
                            }
                            className="w-20 px-2 py-1 text-right text-xs font-mono tabular-nums border border-slate-300 rounded-lg"
                          />
                          <span className="text-xs text-slate-600">%</span>
                        </div>
                      )}
                      <span className="text-xs font-mono tabular-nums font-medium text-slate-700 min-w-[84px] text-right">
                        {computedEntry ? formatMoney(computedEntry.amount, currency) : '—'}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {splitPreview.error && Number.isFinite(parsedAmount) && parsedAmount > 0 && (
            <p role="alert" className="text-xs text-red-700 font-medium">
              {splitPreview.error}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="expense-notes" className="block text-xs font-medium text-slate-700 mb-1">
            Notes (Optional)
          </label>
          <input
            id="expense-notes"
            type="text"
            maxLength={500}
            placeholder="Receipt reference or split rationale..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg min-h-[40px]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold text-white ts-accent-bg ts-press disabled:opacity-50 rounded-lg min-h-[40px]"
          >
            {saving ? 'Saving...' : editingId ? 'Save Expense' : 'Add Expense'}
          </button>
        </div>
      </form>
    </AccessibleModal>
  );
}
