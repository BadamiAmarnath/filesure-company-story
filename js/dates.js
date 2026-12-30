// dates.js: dates and financial years.
// Dates are kept as "YYYY-MM-DD" text: it sorts correctly and avoids time-zone surprises.
// Financial years run 1 April to 31 March and are written "2019-20".

// Read "2019-10-29" or "29/10/2019" (day first, as in India). Returns { iso, style, swapped }.
export function readDate(value) {
  const text = String(value ?? '').trim();
  let y, m, d, style = 'iso';
  let parts = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (parts) {
    [y, m, d] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  } else if ((parts = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) {
    [d, m, y] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
    style = d <= 12 && m <= 12 && d !== m ? 'ambiguous' : 'day-first';   // 05/10 could be 5 Oct or 10 May
  } else {
    return { iso: null };
  }
  if (!isRealDate(y, m, d)) return { iso: null };
  return { iso: toISO(y, m, d), style, swapped: style === 'ambiguous' ? toISO(y, d, m) : null };
}

function isRealDate(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d));   // 31/02 would roll over into March
  return y >= 1900 && y <= 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

function toISO(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function daysBetween(a, b) {   // "2019-06-30", "2020-01-20" → 204
  return Math.round((toUTC(b) - toUTC(a)) / 86_400_000);   // milliseconds in a day
}

function toUTC(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function fyOfDate(iso) {       // "2019-06-30" → "2019-20"; "2019-03-31" → "2018-19"
  const [y, m] = iso.split('-').map(Number);
  return fyLabel(m >= 4 ? y : y - 1);
}

export function fyLabel(startYear) {  // 2019 → "2019-20"
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

export function fyStartYear(fy) { return Number(fy.slice(0, 4)); }   // "2019-20" → 2019
export function fyStart(fy) { return `${fyStartYear(fy)}-04-01`; }
export function fyEnd(fy) { return `${fyStartYear(fy) + 1}-03-31`; }

export function readFY(value) {       // "2019-20" → "2019-20"; "0019-20", "2019-21", "FY20" → null
  const parts = String(value ?? '').trim().match(/^(\d{4})-(\d{2})$/);
  if (!parts) return null;
  const start = Number(parts[1]);
  const ok = start >= 1900 && start < 2100 && Number(parts[2]) === (start + 1) % 100;
  return ok ? fyLabel(start) : null;
}

// If the company was formed after its first financial year began, that year is short.
// Returns its length in months, or null if the first year is a full one (or we can't tell).
export function firstYearMonths(incorporation, yearsWithAccounts) {
  if (!incorporation || !yearsWithAccounts.length) return null;
  const fy = incorporation.fy;
  if (yearsWithAccounts[0].fy !== fy || incorporation.filed <= fyStart(fy)) return null;
  return (daysBetween(incorporation.filed, fyEnd(fy)) + 1) / (365 / 12);
}
