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
import { convertCurrency, formatMoney } from '../lib/currency';
import {
  calculateExpenseSplits,
  getEligibleMembersForExpense,
} from '../lib/splitEngine';
import { clampDateToTripRange } from '../lib/dateProgress';
import { formatAppErrorMessage, makeSafeId } from '../lib/tripHelpers';
import { CATEGORY_LABELS, ExpenseEditorModal } from './ExpenseEditorModal';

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
      setFormError(formatAppErrorMessage(err, 'Could not save expense.'));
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
      setActionError(formatAppErrorMessage(err, 'Unable to delete expense.'));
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

      <ExpenseEditorModal
        open={modalOpen}
        editingId={editingId}
        trip={trip}
        members={members}
        isAdmin={isAdmin}
        customRates={customRates}
        saving={saving}
        formError={formError}
        title={title}
        setTitle={setTitle}
        amountStr={amountStr}
        setAmountStr={setAmountStr}
        currency={currency}
        setCurrency={setCurrency}
        category={category}
        setCategory={setCategory}
        date={date}
        paidByMemberId={paidByMemberId}
        setPaidByMemberId={setPaidByMemberId}
        splitType={splitType}
        setSplitType={setSplitType}
        isUpfront={isUpfront}
        includedIds={includedIds}
        exactInputs={exactInputs}
        setExactInputs={setExactInputs}
        pctInputs={pctInputs}
        setPctInputs={setPctInputs}
        initPercentages={initPercentages}
        notes={notes}
        setNotes={setNotes}
        splitPreview={splitPreview}
        onDateOrUpfrontChange={handleDateOrUpfrontChange}
        onToggleMember={toggleMember}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSubmit}
      />
    </div>
  );
}
