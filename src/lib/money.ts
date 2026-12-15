export const CURRENCIES = ['USD', 'EUR', 'GBP', 'EGP', 'AED', 'SAR'] as const;
export type Currency = (typeof CURRENCIES)[number];

const SYMBOLS: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  EGP: 'E£',
  AED: 'AED ',
  SAR: 'SAR ',
};

export function toCents(amount: number): number {
  return Math.round(amount * 100);
}

export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

/** Formats cents for HTML, e.g. 125050 -> "$1,250.50". */
export function formatMoney(cents: number, currency = 'USD'): string {
  const value = fromCents(cents);
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

/**
 * Formats cents for PDFs. The built-in PDF fonts only cover the WinAnsi
 * character set, so we use plain symbols instead of Intl output.
 */
export function formatMoneyPlain(cents: number, currency = 'USD'): string {
  const symbol = SYMBOLS[currency] ?? `${currency} `;
  return `${symbol}${fromCents(cents).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
