/** Currency is a browser display preference. The simulation always accounts in city units. */
const storageKey = 'fable.currency';
const amountFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const centsFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let currency = 'city';
try {
  if (globalThis.window?.localStorage.getItem(storageKey) === 'USD') currency = 'USD';
} catch { /* Storage can be unavailable in private browsing. */ }

export function getCurrency() { return currency; }

export function setCurrency(value) {
  if ((value !== 'city' && value !== 'USD') || value === currency) return false;
  currency = value;
  try { globalThis.window?.localStorage.setItem(storageKey, value); } catch { /* Keep the session preference. */ }
  return true;
}

function symbol() { return currency === 'USD' ? '$' : '₡'; }

export function fmtMoney(n, { compact = false, sign = false, fractional = false } = {}) {
  const value = fractional ? (n || 0) : Math.round(n || 0);
  const abs = Math.abs(value);
  const format = fractional && currency === 'USD' ? centsFormat : amountFormat;
  const body = compact && abs >= 1e6
    ? (abs / 1e6).toFixed(abs >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M'
    : format.format(abs);
  // Keep the sign and currency together on narrow screens.
  const prefix = value < 0 ? '−\u2060' : sign ? '+\u2060' : '';
  return prefix + symbol() + body;
}

/** Simulation events use ¤ and showcase messages use ₡. Format their original text on display. */
export function localizeMoneyText(text) {
  return String(text).replace(/[¤₡](?=\d)/g, symbol());
}
