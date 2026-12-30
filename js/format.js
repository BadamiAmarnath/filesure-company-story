// format.js: turn numbers and dates into text people read (Indian style).
// Used by clean.js (problem messages) and by the page.

export const LAKH = 1e5;    // ₹1,00,000
export const CRORE = 1e7;   // ₹1,00,00,000

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const INDIAN = new Intl.NumberFormat('en-IN');   // 1840000 → "18,40,000" (made once: faster than toLocaleString each time)

// Rupees → "₹77,000", "₹18.4 lakh", "₹11.25 crore". Missing → "—".
export function money(rupees) {
  if (rupees === null || rupees === undefined) return '—';
  const sign = rupees < 0 ? '−' : '';
  const r = Math.abs(rupees);
  if (r >= CRORE) return `${sign}₹${short(r / CRORE)} crore`;
  if (r >= LAKH) return `${sign}₹${short(r / LAKH)} lakh`;
  return `${sign}₹${INDIAN.format(r)}`;
}

// Same as money() but always with a sign, for changes: "+₹10 lakh", "−₹1.7 lakh".
export function change(rupees) {
  return (rupees > 0 ? '+' : '') + money(rupees);
}

// Rupees → lakh as a plain number, for tables and charts: 21470000 → 214.7
export function inLakh(rupees) {
  return rupees === null ? null : Number((rupees / LAKH).toFixed(2));
}

// 0.0864 → "8.6%"
export function percent(fraction) {
  return `${(fraction * 100).toFixed(1)}%`;
}

// Growth multiple: 11.67 → "nearly 12× (11.7×)", 12.3 → "over 12× (12.3×)", 12.0 → "12×", 0.3 → "0.3×".
export function timesText(x) {
  if (x < 1) return `${Number(x.toFixed(2))}×`;   // the company shrank
  const exact = Number(x.toFixed(1));
  const whole = Math.round(x);
  if (exact === whole) return `${whole}×`;
  return `${exact < whole ? 'nearly' : 'over'} ${whole}× (${exact}×)`;
}

// "2019-10-29" → "29 Oct 2019"
export function dateText(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

// At most 2 decimals, no trailing zeros: 11.246 → "11.25", 18.40 → "18.4", 77.00 → "77".
function short(n) {
  return String(Number(n.toFixed(2)));
}
