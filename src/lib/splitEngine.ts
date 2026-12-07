import {
  CategorySpend,
  DaySpend,
  ExpenseCategory,
  MemberBalance,
  SettlementTransaction,
  SplitEntry,
  SplitType,
  TripExpense,
  TripMember,
} from '../types/trip';
import {
  convertCurrency,
  formatMoney,
  fromMinorUnits,
  roundCurrency,
  toMinorUnits,
} from './currency';

const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  stay: 'Stay & Hotels',
  food: 'Food & Dining',
  transport: 'Transport & Fuel',
  activities: 'Activities & Entry',
  shopping: 'Shopping',
  other: 'Other',
};

/**
 * Deterministic equal split using integer minor-unit allocation.
 * Remainder minor units are distributed +1 to the earliest members in list order.
 */
export function calculateEqualSplit(
  totalAmount: number,
  memberIds: string[],
  currencyCode: string
): SplitEntry[] {
  const uniqueIds = Array.from(new Set(memberIds.filter(Boolean)));
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    throw new Error('Expense amount must be greater than zero.');
  }
  if (uniqueIds.length === 0) {
    throw new Error('Select at least one member to split the expense.');
  }

  const totalUnits = toMinorUnits(totalAmount, currencyCode);
  const count = uniqueIds.length;
  const baseUnits = Math.floor(totalUnits / count);
  const remainder = totalUnits % count;

  // Compute deterministic percentages summing to 100.00
  const totalPctBasisPoints = 10000;
  const basePctBp = Math.floor(totalPctBasisPoints / count);
  const remPctBp = totalPctBasisPoints % count;

  return uniqueIds.map((memberId, index) => {
    const memberUnits = baseUnits + (index < remainder ? 1 : 0);
    const pctBp = basePctBp + (index < remPctBp ? 1 : 0);
    return {
      memberId,
      amount: fromMinorUnits(memberUnits, currencyCode),
      percentage: pctBp / 100,
    };
  });
}

/**
 * Deterministic exact-amount split with strict minor-unit conservation check.
 */
export function calculateExactSplit(
  totalAmount: number,
  exactAmounts: Record<string, number>,
  memberIds: string[],
  currencyCode: string
): SplitEntry[] {
  const uniqueIds = Array.from(new Set(memberIds.filter(Boolean)));
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    throw new Error('Expense amount must be greater than zero.');
  }
  if (uniqueIds.length === 0) {
    throw new Error('Select at least one member to split the expense.');
  }

  const totalUnits = toMinorUnits(totalAmount, currencyCode);
  let sumUnits = 0;

  const parsedEntries = uniqueIds.map((memberId) => {
    const raw = exactAmounts[memberId] ?? 0;
    if (!Number.isFinite(raw) || raw < 0) {
      throw new Error('Exact split amounts must be non-negative numbers.');
    }
    const units = toMinorUnits(raw, currencyCode);
    sumUnits += units;
    return { memberId, units };
  });

  if (sumUnits !== totalUnits) {
    const actualFormatted = formatMoney(fromMinorUnits(sumUnits, currencyCode), currencyCode);
    const expectedFormatted = formatMoney(fromMinorUnits(totalUnits, currencyCode), currencyCode);
    const diffFormatted = formatMoney(
      fromMinorUnits(Math.abs(totalUnits - sumUnits), currencyCode),
      currencyCode
    );
    throw new Error(
      `Exact split amounts sum to ${actualFormatted}, expected ${expectedFormatted} (difference: ${diffFormatted}).`
    );
  }

  return parsedEntries.map(({ memberId, units }) => {
    const amount = fromMinorUnits(units, currencyCode);
    const percentage = totalUnits > 0 ? Math.round((units / totalUnits) * 10000) / 100 : 0;
    return {
      memberId,
      amount,
      percentage,
    };
  });
}

/**
 * Deterministic percentage split using Hamilton's Largest Remainder Method on minor units.
 * Guarantees shares sum to exact totalAmount in minor units with zero drift.
 */
export function calculatePercentageSplit(
  totalAmount: number,
  percentages: Record<string, number>,
  memberIds: string[],
  currencyCode: string
): SplitEntry[] {
  const uniqueIds = Array.from(new Set(memberIds.filter(Boolean)));
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    throw new Error('Expense amount must be greater than zero.');
  }
  if (uniqueIds.length === 0) {
    throw new Error('Select at least one member to split the expense.');
  }

  let pctSum = 0;
  const pctList = uniqueIds.map((memberId) => {
    const pct = percentages[memberId] ?? 0;
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      throw new Error('Each member percentage must be between 0% and 100%.');
    }
    pctSum += pct;
    return { memberId, pct };
  });

  if (Math.abs(pctSum - 100) > 0.05) {
    throw new Error(`Percentages must total 100% (currently ${pctSum.toFixed(2)}%).`);
  }

  const totalUnits = toMinorUnits(totalAmount, currencyCode);

  const allocations = pctList.map(({ memberId, pct }, index) => {
    const normalizedPct = pctSum === 100 ? pct : (pct / pctSum) * 100;
    const rawUnits = (totalUnits * normalizedPct) / 100;
    const floorUnits = Math.floor(rawUnits);
    return {
      index,
      memberId,
      pct: Math.round(pct * 100) / 100,
      floorUnits,
      remainder: rawUnits - floorUnits,
    };
  });

  const allocatedSum = allocations.reduce((acc, item) => acc + item.floorUnits, 0);
  let remainingUnits = totalUnits - allocatedSum;

  // Deterministic largest-remainder sort (tie-break by original order)
  const ranked = [...allocations].sort((a, b) => {
    if (Math.abs(b.remainder - a.remainder) > 1e-12) {
      return b.remainder - a.remainder;
    }
    return a.index - b.index;
  });

  const bonusUnits = new Map<string, number>();
  for (let i = 0; i < remainingUnits && i < ranked.length; i++) {
    bonusUnits.set(ranked[i].memberId, (bonusUnits.get(ranked[i].memberId) ?? 0) + 1);
  }

  return allocations.map((item) => {
    const finalUnits = item.floorUnits + (bonusUnits.get(item.memberId) ?? 0);
    return {
      memberId: item.memberId,
      amount: fromMinorUnits(finalUnits, currencyCode),
      percentage: item.pct,
    };
  });
}

export function calculateExpenseSplits(params: {
  splitType: SplitType;
  totalAmount: number;
  memberIds: string[];
  currencyCode: string;
  exactAmounts?: Record<string, number>;
  percentages?: Record<string, number>;
}): SplitEntry[] {
  const { splitType, totalAmount, memberIds, currencyCode, exactAmounts, percentages } = params;
  if (splitType === 'equal') {
    return calculateEqualSplit(totalAmount, memberIds, currencyCode);
  }
  if (splitType === 'exact') {
    return calculateExactSplit(totalAmount, exactAmounts ?? {}, memberIds, currencyCode);
  }
  return calculatePercentageSplit(totalAmount, percentages ?? {}, memberIds, currencyCode);
}

/**
 * Deterministic check for late-joiner and early-exit eligibility on a given expense date.
 */
export function isMemberEligibleOnDate(
  member: TripMember,
  expenseDateIso: string,
  isUpfront: boolean
): boolean {
  if (isUpfront) {
    return member.isActive || !member.leftAt;
  }

  const hasTimeOnExpense = expenseDateIso.includes('T');
  const expDatePart = expenseDateIso.slice(0, 10);
  const joinDatePart = (member.joinedAt || '').slice(0, 10);
  const leftDatePart = (member.leftAt || '').slice(0, 10);

  if (hasTimeOnExpense && member.joinedAt.includes('T')) {
    const expMs = Date.parse(expenseDateIso);
    const joinMs = Date.parse(member.joinedAt);
    if (!Number.isNaN(expMs) && !Number.isNaN(joinMs) && expMs < joinMs) {
      return false;
    }
    if (!member.isActive && member.leftAt) {
      const leftMs = Date.parse(member.leftAt);
      if (!Number.isNaN(expMs) && !Number.isNaN(leftMs) && expMs > leftMs) {
        return false;
      }
    }
    return true;
  }

  if (joinDatePart && expDatePart < joinDatePart) {
    return false;
  }
  if (!member.isActive && leftDatePart && expDatePart > leftDatePart) {
    return false;
  }
  return true;
}

export function getEligibleMembersForExpense(
  members: TripMember[],
  expenseDateIso: string,
  isUpfront: boolean
): TripMember[] {
  return members.filter((m) => isMemberEligibleOnDate(m, expenseDateIso, isUpfront));
}

/**
 * Greedy minimum-transaction debt simplification in integer minor units.
 */
export function simplifyDebtsGreedy(
  balances: MemberBalance[],
  baseCurrency: string
): SettlementTransaction[] {
  interface Node {
    memberId: string;
    memberName: string;
    units: number;
  }

  const creditors: Node[] = [];
  const debtors: Node[] = [];

  for (const b of balances) {
    const units = toMinorUnits(b.netBalance, baseCurrency);
    if (units > 0) {
      creditors.push({ memberId: b.memberId, memberName: b.memberName, units });
    } else if (units < 0) {
      debtors.push({ memberId: b.memberId, memberName: b.memberName, units: Math.abs(units) });
    }
  }

  creditors.sort((a, b) => b.units - a.units || a.memberId.localeCompare(b.memberId));
  debtors.sort((a, b) => b.units - a.units || a.memberId.localeCompare(b.memberId));

  const transactions: SettlementTransaction[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const transferUnits = Math.min(debtor.units, creditor.units);

    if (transferUnits > 0) {
      transactions.push({
        id: `${debtor.memberId}__${creditor.memberId}__${transactions.length}`,
        fromMemberId: debtor.memberId,
        fromName: debtor.memberName,
        toMemberId: creditor.memberId,
        toName: creditor.memberName,
        amount: fromMinorUnits(transferUnits, baseCurrency),
        currency: baseCurrency,
      });
    }

    debtor.units -= transferUnits;
    creditor.units -= transferUnits;

    if (debtor.units === 0) i++;
    if (creditor.units === 0) j++;
  }

  return transactions;
}

/**
 * Computes full trip financial summary in baseCurrency (and converts foreign-currency expenses deterministically).
 */
export function computeTripAnalytics(
  members: TripMember[],
  expenses: TripExpense[],
  baseCurrency: string,
  customRatesPerUSD?: Record<string, number>
): {
  totalSpend: number;
  balances: MemberBalance[];
  settlements: SettlementTransaction[];
  categoryTotals: CategorySpend[];
  dayTotals: DaySpend[];
} {
  const paidUnits = new Map<string, number>();
  const consumedUnits = new Map<string, number>();
  const categoryUnits = new Map<ExpenseCategory, number>();
  const dayUnits = new Map<string, number>();

  for (const m of members) {
    paidUnits.set(m.id, 0);
    consumedUnits.set(m.id, 0);
  }

  let totalTripUnits = 0;

  for (const expense of expenses) {
    const expenseBaseAmount =
      expense.currency.toUpperCase() === baseCurrency.toUpperCase()
        ? expense.amount
        : convertCurrency(expense.amount, expense.currency, baseCurrency, customRatesPerUSD);

    const expTotalUnits = toMinorUnits(expenseBaseAmount, baseCurrency);
    totalTripUnits += expTotalUnits;

    // Credit payer
    paidUnits.set(
      expense.paidByMemberId,
      (paidUnits.get(expense.paidByMemberId) ?? 0) + expTotalUnits
    );

    // Debit split participants deterministically in baseCurrency minor units
    const scaleRatio = expense.amount > 0 ? expenseBaseAmount / expense.amount : 1;
    let allocatedBaseUnits = 0;
    const rawSplitUnits = expense.splits.map((s, idx) => {
      const convertedShare =
        expense.currency.toUpperCase() === baseCurrency.toUpperCase()
          ? s.amount
          : s.amount * scaleRatio;
      const exactUnits = convertedShare * Math.pow(10, toMinorUnits(1, baseCurrency).toString().length - 1);
      const floorU = Math.floor(exactUnits);
      allocatedBaseUnits += floorU;
      return {
        idx,
        memberId: s.memberId,
        floorU,
        rem: exactUnits - floorU,
      };
    });

    const diffUnits = expTotalUnits - allocatedBaseUnits;
    if (diffUnits > 0 && rawSplitUnits.length > 0) {
      const byRem = [...rawSplitUnits].sort((a, b) => b.rem - a.rem || a.idx - b.idx);
      for (let k = 0; k < diffUnits && k < byRem.length; k++) {
        byRem[k].floorU += 1;
      }
    } else if (diffUnits < 0 && rawSplitUnits.length > 0) {
      const byRemAsc = [...rawSplitUnits].sort((a, b) => a.rem - b.rem || a.idx - b.idx);
      for (let k = 0; k < Math.abs(diffUnits) && k < byRemAsc.length; k++) {
        if (byRemAsc[k].floorU > 0) byRemAsc[k].floorU -= 1;
      }
    }

    for (const s of rawSplitUnits) {
      consumedUnits.set(s.memberId, (consumedUnits.get(s.memberId) ?? 0) + s.floorU);
    }

    // Category aggregation
    categoryUnits.set(
      expense.category,
      (categoryUnits.get(expense.category) ?? 0) + expTotalUnits
    );

    // Day aggregation
    const dayKey = (expense.date || '').slice(0, 10) || 'Unknown';
    dayUnits.set(dayKey, (dayUnits.get(dayKey) ?? 0) + expTotalUnits);
  }

  const balances: MemberBalance[] = members.map((m) => {
    const paidU = paidUnits.get(m.id) ?? 0;
    const consumedU = consumedUnits.get(m.id) ?? 0;
    const netU = paidU - consumedU;
    return {
      memberId: m.id,
      memberName: m.name,
      gender: m.gender,
      role: m.role,
      isActive: m.isActive,
      paid: roundCurrency(fromMinorUnits(paidU, baseCurrency), baseCurrency),
      consumed: roundCurrency(fromMinorUnits(consumedU, baseCurrency), baseCurrency),
      netBalance: roundCurrency(fromMinorUnits(netU, baseCurrency), baseCurrency),
    };
  });

  const settlements = simplifyDebtsGreedy(balances, baseCurrency);

  const allCategories: ExpenseCategory[] = [
    'stay',
    'food',
    'transport',
    'activities',
    'shopping',
    'other',
  ];

  const categoryTotals: CategorySpend[] = allCategories
    .map((cat) => {
      const u = categoryUnits.get(cat) ?? 0;
      const amount = fromMinorUnits(u, baseCurrency);
      const percentage = totalTripUnits > 0 ? Math.round((u / totalTripUnits) * 1000) / 10 : 0;
      return {
        category: cat,
        label: CATEGORY_LABELS[cat],
        amount,
        percentage,
      };
    })
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const dayTotals: DaySpend[] = Array.from(dayUnits.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, u]) => ({
      date,
      label: formatShortDate(date),
      amount: fromMinorUnits(u, baseCurrency),
    }));

  return {
    totalSpend: fromMinorUnits(totalTripUnits, baseCurrency),
    balances,
    settlements,
    categoryTotals,
    dayTotals,
  };
}

function formatShortDate(isoDate: string): string {
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return isoDate;
  return new Date(parsed).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}
