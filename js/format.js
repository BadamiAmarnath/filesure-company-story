// format.js: turn numbers and dates into text people read (Indian style).
// Used by clean.js (problem messages) and by the page.

export const LAKH = 1e5;    // ₹1,00,000
export const CRORE = 1e7;   // ₹1,00,00,000

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const INDIAN = new Intl.NumberFormat('en-IN');   // 1840000 → "18,40,000" (made once: faster than toLocaleString each time)
const DECIMALS = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });   // 1124.6 → "1,124.6"

// Rupees → "₹77,000", "₹18.4 lakh", "₹11.25 crore". Missing → "—".
export function money(rupees) {
  if (rupees === null || rupees === undefined) return '—';
  const sign = rupees < 0 ? '−' : '';
  const r = Math.abs(rupees);
  if (r >= CRORE) return `${sign}₹${short(r / CRORE)} crore`;
  if (r >= LAKH) return `${sign}₹${short(r / LAKH)} lakh`;
  return `${sign}₹${INDIAN.format(r)}`;
}

// Every rupee, for exact figures: 21470000 → "₹2,14,70,000", -2260000 → "−₹22,60,000".
export function exact(rupees) {
  if (rupees === null || rupees === undefined) return '—';
  return `${rupees < 0 ? '−' : ''}₹${INDIAN.format(Math.abs(rupees))}`;
}

// Short labels for chart axes: "₹12 Cr", "₹50 L", "₹0", "−₹25 L".
export function tickText(rupees) {
  if (rupees === 0) return '₹0';
  const sign = rupees < 0 ? '−' : '';
  const r = Math.abs(rupees);
  if (r >= CRORE) return `${sign}₹${short(r / CRORE)} Cr`;
  if (r >= LAKH) return `${sign}₹${short(r / LAKH)} L`;
  return `${sign}₹${INDIAN.format(r)}`;
}

// A figure the way the file wrote it, with its unit: (1124.6, 'lakhs') → "₹1,124.6 lakh", (6.38, 'crores') → "₹6.38 crore".
export function asFiledText(value, unit) {
  const n = `${value < 0 ? '−' : ''}₹${DECIMALS.format(Math.abs(value))}`;
  return unit === 'lakhs' ? `${n} lakh` : unit === 'crores' ? `${n} crore` : n;
}

// An Accounts filing's figures exactly as written in the file: "Revenue 8.91, profit 0.77 (in lakhs)".
export function filedFigures(a) {
  return `Revenue ${a.raw.revenue}, profit ${a.raw.profit} (in ${a.unit})`;
}

// Same as money() but always with a sign, for changes: "+₹10 lakh", "−₹1.7 lakh", "no change".
export function change(rupees) {
  if (rupees === 0) return 'no change';
  return (rupees > 0 ? '+' : '') + money(rupees);
}

// Rupees → lakh as a plain number, for tables and charts: 21470000 → 214.7
export function inLakh(rupees) {
  return rupees === null ? null : Number((rupees / LAKH).toFixed(2));
}

// 0.0864 → "8.6%", -0.168 → "−16.8%"
export function percent(fraction) {
  return `${fraction < 0 ? '−' : ''}${Math.abs(fraction * 100).toFixed(1)}%`;
}

// Growth in plain words: 11.67 → "11.7 times", 12 → "12 times", 1.4 → "Up 40.0%", 0.7 → "Down 30.0%".
export function timesText(x) {
  if (x >= 2) return `${Number(x.toFixed(1))} times`;
  return `${x >= 1 ? 'Up' : 'Down'} ${percent(Math.abs(x - 1))}`;
}

// "2019-10-29" → "29 Oct 2019"
export function dateText(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

// At most 2 decimals, no trailing zeros, Indian grouping: 11.246 → "11.25", 18.40 → "18.4", 500000 → "5,00,000".
function short(n) {
  return DECIMALS.format(n);
}
