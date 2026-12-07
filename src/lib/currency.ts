export interface CurrencyDefinition {
  code: string;
  name: string;
  symbol: string;
  minorUnits: number;
  /** Units of this currency per 1 USD (deterministic fallback baseline) */
  ratePerUSD: number;
}

export const WORLD_CURRENCIES: CurrencyDefinition[] = [
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', minorUnits: 2, ratePerUSD: 84.5 },
  { code: 'USD', name: 'US Dollar', symbol: '$', minorUnits: 2, ratePerUSD: 1.0 },
  { code: 'EUR', name: 'Euro', symbol: '€', minorUnits: 2, ratePerUSD: 0.92 },
  { code: 'GBP', name: 'British Pound', symbol: '£', minorUnits: 2, ratePerUSD: 0.79 },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥', minorUnits: 0, ratePerUSD: 153.2 },
  { code: 'AED', name: 'UAE Dirham', symbol: 'د.إ', minorUnits: 2, ratePerUSD: 3.6725 },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', minorUnits: 2, ratePerUSD: 1.34 },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', minorUnits: 2, ratePerUSD: 1.53 },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$', minorUnits: 2, ratePerUSD: 1.39 },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF', minorUnits: 2, ratePerUSD: 0.88 },
  { code: 'CNY', name: 'Chinese Yuan', symbol: '¥', minorUnits: 2, ratePerUSD: 7.24 },
  { code: 'THB', name: 'Thai Baht', symbol: '฿', minorUnits: 2, ratePerUSD: 34.4 },
  { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM', minorUnits: 2, ratePerUSD: 4.46 },
  { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp', minorUnits: 0, ratePerUSD: 15850 },
  { code: 'KRW', name: 'South Korean Won', symbol: '₩', minorUnits: 0, ratePerUSD: 1395 },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$', minorUnits: 2, ratePerUSD: 7.78 },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$', minorUnits: 2, ratePerUSD: 1.68 },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr', minorUnits: 2, ratePerUSD: 10.9 },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr', minorUnits: 2, ratePerUSD: 11.05 },
  { code: 'DKK', name: 'Danish Krone', symbol: 'kr', minorUnits: 2, ratePerUSD: 6.86 },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R', minorUnits: 2, ratePerUSD: 18.1 },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$', minorUnits: 2, ratePerUSD: 5.82 },
  { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$', minorUnits: 2, ratePerUSD: 20.15 },
  { code: 'TRY', name: 'Turkish Lira', symbol: '₺', minorUnits: 2, ratePerUSD: 34.6 },
  { code: 'SAR', name: 'Saudi Riyal', symbol: '﷼', minorUnits: 2, ratePerUSD: 3.75 },
  { code: 'QAR', name: 'Qatari Riyal', symbol: 'QR', minorUnits: 2, ratePerUSD: 3.64 },
  { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'KD', minorUnits: 3, ratePerUSD: 0.307 },
  { code: 'OMR', name: 'Omani Rial', symbol: 'OMR', minorUnits: 3, ratePerUSD: 0.385 },
  { code: 'NPR', name: 'Nepalese Rupee', symbol: 'रू', minorUnits: 2, ratePerUSD: 135.2 },
  { code: 'LKR', name: 'Sri Lankan Rupee', symbol: 'Rs', minorUnits: 2, ratePerUSD: 292.5 },
  { code: 'BDT', name: 'Bangladeshi Taka', symbol: '৳', minorUnits: 2, ratePerUSD: 119.5 },
  { code: 'VND', name: 'Vietnamese Dong', symbol: '₫', minorUnits: 0, ratePerUSD: 25400 },
  { code: 'PHP', name: 'Philippine Peso', symbol: '₱', minorUnits: 2, ratePerUSD: 58.6 },
  { code: 'PLN', name: 'Polish Zloty', symbol: 'zł', minorUnits: 2, ratePerUSD: 4.05 },
  { code: 'CZK', name: 'Czech Koruna', symbol: 'Kč', minorUnits: 2, ratePerUSD: 23.8 },
  { code: 'HUF', name: 'Hungarian Forint', symbol: 'Ft', minorUnits: 0, ratePerUSD: 386 },
  { code: 'ILS', name: 'Israeli Shekel', symbol: '₪', minorUnits: 2, ratePerUSD: 3.68 },
  { code: 'EGP', name: 'Egyptian Pound', symbol: 'E£', minorUnits: 2, ratePerUSD: 49.5 },
  { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh', minorUnits: 2, ratePerUSD: 129.0 },
];

const CURRENCY_MAP = new Map<string, CurrencyDefinition>(
  WORLD_CURRENCIES.map((c) => [c.code, c])
);

export function getCurrencyInfo(code: string): CurrencyDefinition {
  const normalized = (code || 'INR').toUpperCase();
  return (
    CURRENCY_MAP.get(normalized) ?? {
      code: normalized,
      name: normalized,
      symbol: normalized,
      minorUnits: 2,
      ratePerUSD: 1,
    }
  );
}

export function getMinorFactor(currencyCode: string): number {
  const { minorUnits } = getCurrencyInfo(currencyCode);
  return Math.pow(10, minorUnits);
}

export function toMinorUnits(amount: number, currencyCode: string): number {
  if (!Number.isFinite(amount)) return 0;
  const factor = getMinorFactor(currencyCode);
  return Math.round(amount * factor);
}

export function fromMinorUnits(minorUnitsAmount: number, currencyCode: string): number {
  const factor = getMinorFactor(currencyCode);
  return minorUnitsAmount / factor;
}

export function roundCurrency(amount: number, currencyCode: string): number {
  return fromMinorUnits(toMinorUnits(amount, currencyCode), currencyCode);
}

/**
 * Deterministic currency conversion using USD-anchored rates (or supplied override rates).
 * Never delegates calculations to any LLM.
 */
export function convertCurrency(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  customRatesPerUSD?: Record<string, number>
): number {
  if (!Number.isFinite(amount)) {
    throw new Error('Amount must be a finite number.');
  }
  const fromCode = fromCurrency.toUpperCase();
  const toCode = toCurrency.toUpperCase();
  if (fromCode === toCode) {
    return roundCurrency(amount, toCode);
  }

  const fromRate = customRatesPerUSD?.[fromCode] ?? getCurrencyInfo(fromCode).ratePerUSD;
  const toRate = customRatesPerUSD?.[toCode] ?? getCurrencyInfo(toCode).ratePerUSD;

  if (!Number.isFinite(fromRate) || fromRate <= 0 || !Number.isFinite(toRate) || toRate <= 0) {
    throw new Error(`Invalid exchange rate for conversion ${fromCode} -> ${toCode}.`);
  }

  const amountInUSD = amount / fromRate;
  const converted = amountInUSD * toRate;
  return roundCurrency(converted, toCode);
}

export function getExchangeRate(
  fromCurrency: string,
  toCurrency: string,
  customRatesPerUSD?: Record<string, number>
): number {
  const fromCode = fromCurrency.toUpperCase();
  const toCode = toCurrency.toUpperCase();
  if (fromCode === toCode) return 1;
  const fromRate = customRatesPerUSD?.[fromCode] ?? getCurrencyInfo(fromCode).ratePerUSD;
  const toRate = customRatesPerUSD?.[toCode] ?? getCurrencyInfo(toCode).ratePerUSD;
  return toRate / fromRate;
}

export function formatMoney(amount: number, currencyCode: string): string {
  const info = getCurrencyInfo(currencyCode);
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: info.code,
      minimumFractionDigits: info.minorUnits,
      maximumFractionDigits: info.minorUnits,
    }).format(roundCurrency(amount, info.code));
  } catch {
    const fixed = roundCurrency(amount, info.code).toFixed(info.minorUnits);
    return `${info.symbol}${fixed}`;
  }
}
