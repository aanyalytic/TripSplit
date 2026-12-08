import { FormEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ExpenseCategory,
  SplitType,
  Trip,
  TripExpense,
  TripMember,
} from '../types/trip';
import {
  convertCurrency,
  formatMoney,
  getExchangeRate,
  WORLD_CURRENCIES,
} from '../lib/currency';
import {
  calculateExpenseSplits,
  getEligibleMembersForExpense,
  isMemberEligibleOnDate,
} from '../lib/splitEngine';
import { clampDateToTripRange } from '../lib/dateProgress';
import { makeSafeId } from '../services/tripService';
import { AccessibleModal } from './AccessibleModal';

interface ExpensesViewProps {
  trip: Trip;
  members: TripMember[];
  expenses: TripExpense[];
  isAdmin: boolean;
  isClosed: boolean;
  currentUid: string;
  displayCurrency: string;
  todayDateKey: string;
  customRates?: Record<string, number>;
  onSaveExpense: (expense: TripExpense, isNew: boolean) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
}

const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  stay: 'Stay',
  food: 'Food',
  transport: 'Transport',
  activities: 'Activities',
  shopping: 'Shopping',
  other: 'Other',
};

export function ExpensesView({
  trip,
  members,
  expenses,
  isAdmin,
  isClosed,
  currentUid,
  displayCurrency,
  todayDateKey,
  customRates,
  onSaveExpense,
  onDeleteExpense,
}: ExpensesViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | 'all'>('all');
  const [upfrontOnly, setUpfrontOnly] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [currency, setCurrency] = useState(trip.baseCurrency);
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [date, setDate] = useState(trip.startDate);
  const [paidByMemberId, setPaidByMemberId] = useState(members[0]?.id ?? '');
  const [splitType, setSplitType] = useState<SplitType>('equal');
  const [isUpfront, setIsUpfront] = useState(false);
  const [includedIds, setIncludedIds] = useState<string[]>([]);
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [pctInputs, setPctInputs] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');

  const memberNameMap = useMemo(
    () => new Map(members.map((m) => [m.id, m.name])),
    [members]
  );

  const fmtDisplay = (amountInBase: number) => {
    const converted = convertCurrency(amountInBase, trip.baseCurrency, displayCurrency, customRates);
    return formatMoney(converted, displayCurrency);
  };

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (upfrontOnly && !e.isUpfront) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const payer = memberNameMap.get(e.paidByMemberId)?.toLowerCase() ?? '';
        return (
          e.title.toLowerCase().includes(q) ||
          e.notes.toLowerCase().includes(q) ||
          payer.includes(q)
        );
      }
      return true;
    });
  }, [expenses, categoryFilter, upfrontOnly, searchQuery, memberNameMap]);

  const initPercentages = (ids: string[]) => {
    if (ids.length === 0) return {};
    const base = Math.floor((100 / ids.length) * 100) / 100;
    const map: Record<string, string> = {};
    let running = 0;
    ids.forEach((id, i) => {
      if (i === ids.length - 1) {
        map[id] = (100 - running).toFixed(2);
      } else {
        map[id] = base.toFixed(2);
        running += base;
      }
    });
    return map;
  };

  const openAddModal = () => {
    const defaultDate = clampDateToTripRange(todayDateKey, trip.startDate, trip.endDate);
    const eligible = getEligibleMembersForExpense(members, defaultDate, false);
    const defaultIds = eligible.map((m) => m.id);
    setEditingId(null);
    setFormError(null);
    setTitle('');
    setAmountStr('');
    setCurrency(trip.baseCurrency);
    setCategory('food');
    setDate(defaultDate);
    setPaidByMemberId(eligible[0]?.id ?? members[0]?.id ?? '');
    setSplitType('equal');
    setIsUpfront(false);
    setIncludedIds(defaultIds);
    setExactInputs({});
    setPctInputs(initPercentages(defaultIds));
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (exp: TripExpense) => {
    setEditingId(exp.id);
    setFormError(null);
    setTitle(exp.title);
    setAmountStr(String(exp.amount));
    setCurrency(exp.currency);
    setCategory(exp.category);
    setDate(exp.date.slice(0, 10));
    setPaidByMemberId(exp.paidByMemberId);
    setSplitType(exp.splitType);
    setIsUpfront(exp.isUpfront);
    setIncludedIds(exp.includedMemberIds);
    const exMap: Record<string, string> = {};
    const pMap: Record<string, string> = {};
    for (const s of exp.splits) {
      exMap[s.memberId] = String(s.amount);
      pMap[s.memberId] = String(s.percentage);
    }
    setExactInputs(exMap);
    setPctInputs(pMap);
    setNotes(exp.notes);
    setModalOpen(true);
  };

  const handleDateOrUpfrontChange = (nextDate: string, nextUpfront: boolean) => {
    setDate(nextDate);
    setIsUpfront(nextUpfront);
    const eligibleIds = getEligibleMembersForExpense(members, nextDate, nextUpfront).map(
      (m) => m.id
    );
    if (!editingId) {
      setIncludedIds(eligibleIds);
      setPctInputs(initPercentages(eligibleIds));
    } else {
      const eligibleSet = new Set(eligibleIds);
      const filteredIds = includedIds.filter((id) => eligibleSet.has(id));
      setIncludedIds(filteredIds);
      if (splitType === 'percentage') {
        setPctInputs(initPercentages(filteredIds));
      }
    }
  };

  const toggleMember = (memberId: string, eligible: boolean) => {
    if (!eligible && !isAdmin) return;
    const next = includedIds.includes(memberId)
      ? includedIds.filter((id) => id !== memberId)
      : [...includedIds, memberId];
    setIncludedIds(next);
    if (splitType === 'percentage') {
      setPctInputs(initPercentages(next));
    }
  };

  const parsedAmount = Number(amountStr);
  const splitPreview = useMemo(() => {
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || includedIds.length === 0) {
      return { splits: [], error: null as string | null };
    }
    try {
      const exactNum: Record<string, number> = {};
      const pctNum: Record<string, number> = {};
      for (const id of includedIds) {
        exactNum[id] = Number(exactInputs[id] || 0);
        pctNum[id] = Number(pctInputs[id] || 0);
      }
      const splits = calculateExpenseSplits({
        splitType,
        totalAmount: parsedAmount,
        memberIds: includedIds,
        currencyCode: currency,
        exactAmounts: exactNum,
        percentages: pctNum,
      });
      return { splits, error: null };
    } catch (e) {
      return { splits: [], error: e instanceof Error ? e.message : 'Invalid split values' };
    }
  }, [parsedAmount, includedIds, splitType, currency, exactInputs, pctInputs]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Please enter an expense title.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Amount must be greater than zero.');
      return;
    }
    if (!paidByMemberId) {
      setFormError('Please select who paid for this expense.');
      return;
    }
    if (includedIds.length === 0) {
      setFormError('Select at least one member to split this expense.');
      return;
    }
    if (splitPreview.error || splitPreview.splits.length === 0) {
      setFormError(splitPreview.error || 'Please fix the split distribution.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const amountInBase = convertCurrency(parsedAmount, currency, trip.baseCurrency, customRates);
      const expense: TripExpense = {
        id: editingId ?? makeSafeId('exp'),
        tripId: trip.id,
        title: title.trim(),
        amount: parsedAmount,
        currency,
        amountInBase,
        category,
        date,
        paidByMemberId,
        splitType,
        isUpfront,
        includedMemberIds: includedIds,
        splits: splitPreview.splits,
        notes: notes.trim(),
        createdByUid: currentUid,
      };
      await onSaveExpense(expense, !editingId);
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save expense.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (expenseId: string) => {
    setDeletingId(expenseId);
    setActionError(null);
    try {
      await onDeleteExpense(expenseId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete expense.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {actionError && (
        <div
          role="alert"
          className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-2 text-xs text-red-800"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            {actionError}
          </span>
          <button
            type="button"
            aria-label="Dismiss expense error"
            onClick={() => setActionError(null)}
            className="text-red-700 hover:text-red-900 p-1"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
      {/* Header & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Shared Expense Ledger</h2>
            <p className="text-xs text-slate-500">
              {expenses.length} recorded expenses · Automatic late-joiner &amp; early-exit enforcement
            </p>
          </div>
          <button
            type="button"
            disabled={isClosed || members.length === 0}
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white ts-accent-bg ts-press disabled:opacity-50 rounded-lg min-h-[40px] shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Expense
          </button>
        </div>

        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Search expenses by title, payer, or notes"
              placeholder="Search title, payer, or notes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg ts-input"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(['all', 'stay', 'food', 'transport', 'activities', 'shopping', 'other'] as const).map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={categoryFilter === cat}
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                      categoryFilter === cat
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat === 'all' ? 'All' : CATEGORY_LABELS[cat]}
                  </button>
                )
              )}
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer px-2">
              <input
                type="checkbox"
                checked={upfrontOnly}
                onChange={(e) => setUpfrontOnly(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              Upfront only
            </label>
          </div>
        </div>
      </div>

      {/* Expense List */}
      {filteredExpenses.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <Receipt className="w-8 h-8 text-slate-400 mx-auto" />
          <h3 className="text-base font-semibold text-slate-900">
            {expenses.length === 0 ? 'No expenses recorded yet' : 'No matching expenses'}
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {expenses.length === 0
              ? 'Log your first shared expense with equal, exact, or percentage splits.'
              : 'Try clearing your search or category filter.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500 text-left">
                  <th className="py-3 px-4 font-medium">Expense</th>
                  <th className="py-3 px-3 font-medium">Date</th>
                  <th className="py-3 px-3 font-medium">Paid By</th>
                  <th className="py-3 px-3 font-medium">Split</th>
                  <th className="py-3 px-3 font-medium text-right">Amount</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredExpenses.map((exp) => {
                  const payerName = memberNameMap.get(exp.paidByMemberId) ?? 'Unknown';
                  const convertedBase = convertCurrency(
                    exp.amount,
                    exp.currency,
                    trip.baseCurrency,
                    customRates
                  );
                  return (
                    <tr key={exp.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-900">{exp.title}</div>
                        <div className="text-xs text-slate-500">
                          {CATEGORY_LABELS[exp.category]}
                          {exp.isUpfront ? ' · Upfront / Fixed' : ''}
                          {exp.notes ? ` · ${exp.notes}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {exp.date.slice(0, 10)}
                      </td>
                      <td className="py-3.5 px-3 text-slate-800 whitespace-nowrap">{payerName}</td>
                      <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                        <span className="capitalize">{exp.splitType}</span> · {exp.splits.length} travelers
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{fmtDisplay(convertedBase)}</div>
                        {exp.currency !== displayCurrency && (
                          <div className="text-xs text-slate-500">
                            Orig: {formatMoney(exp.amount, exp.currency)}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {!isClosed ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Edit ${exp.title}`}
                              onClick={() => openEditModal(exp)}
                              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                            >
                              <Edit3 className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === exp.id}
                              aria-label={`Delete ${exp.title}`}
                              onClick={() => void handleDelete(exp.id)}
                              className="p-2 text-red-600 hover:text-red-800 hover:bg-red-50 disabled:opacity-50 rounded-lg"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-600">Locked</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Expense Modal */}
      <AccessibleModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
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
            onClick={() => setModalOpen(false)}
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

        <form onSubmit={handleSubmit} className="space-y-4">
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
                onChange={(e) => handleDateOrUpfrontChange(e.target.value, isUpfront)}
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
                  onChange={(e) => handleDateOrUpfrontChange(date, e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                Upfront / Fixed Cost (custom participants)
              </label>
            </div>
          </div>

          {/* Split Type Selector */}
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

            {/* Member Selection + Split Inputs */}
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
                        onChange={() => toggleMember(m.id, eligible)}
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
              onClick={() => setModalOpen(false)}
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
    </div>
  );
}
