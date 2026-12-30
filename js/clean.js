// clean.js: read a company's filings, clean them, and build the year-by-year data.
// Plain functions only (no page code), so the web page and the tests can both use it.
//
//   buildStory(text) → { company, note, rowsInFile, filings, merged, leftOut, years, problems, summary }
//                    or { error } with a friendly message. It never throws.
//
// Every problem is { type, title, ids, detail, fy, filed, shown }. The four types follow our rules:
//   fixed: we changed something and still show the original
//   flag:  we can't know the right value, so we show what was filed, with a warning
//   gap:   something is missing; we leave it empty and never fill it in
//   check: a point worth knowing or checking

import { money, change, dateText, percent, filedFigures } from './format.js';
import { readDate, readFY, fyOfDate, fyLabel, fyStartYear, fyEnd, firstYearMonths } from './dates.js';
import { CHECKS, problem } from './checks.js';

// ---------- Settings: change these first ----------

export const MAX_CHARS = 2_000_000;                       // refuse files over ~2 MB
const UNIT_SIZE = { rupees: 1, lakhs: 1e5, crores: 1e7 };   // rupees in one unit
const FORMS = ['Incorporation', 'Accounts', 'Annual return', 'Share allotment',
  'Loan registered', 'Loan repaid', 'Director left', 'Director joined'];
const FAR_OFF = 20;   // more than 20× away from BOTH neighbouring years looks wrong
const CLOSE = 5;      // after fixing the unit, it must be within 5× of both neighbours
const MARGIN_POINTS = 2;   // ...and its margin (profit ÷ revenue) within 2 percentage points of both neighbours
const TYPE_ORDER = ['fixed', 'flag', 'gap', 'check'];   // order of the problems list

// ---------- 1. Read the file ----------

// Text → { company, note, rows } or { error }. Never throws.
export function readFilings(text) {
  if (typeof text !== 'string' || !text.trim()) return { error: 'The file is empty.' };
  if (text.length > MAX_CHARS) return { error: 'This file is too big (over 2 MB). Please use a smaller file.' };
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: 'This file is not valid JSON, so it can\'t be read. Look for a missing comma, quote or bracket.' };
  }
  if (Array.isArray(data)) data = { filings: data };   // a plain list of filings is fine too
  if (!data || typeof data !== 'object' || !Array.isArray(data.filings)) {
    return { error: 'No list of filings ("filings": [...]) was found in this file.' };
  }
  if (data.filings.length === 0) return { error: 'This file has no filings in it.' };
  return { company: cleanText(data.company), note: cleanText(data.note), rows: data.filings };
}

// Fetch a file from the website and build the story. Network errors become a message too.
export async function loadStory(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) return { error: `Could not load the filings file (error ${response.status}).` };
    return buildStory(await response.text());
  } catch {
    return { error: 'Could not load the filings file. Check your internet connection and try again.' };
  }
}

// ---------- 2. The whole pipeline (the steps run in this order on purpose) ----------

export function buildStory(text) {
  const file = readFilings(text);
  if (file.error) return { error: file.error };

  const problems = [];
  if (!file.company) {
    problems.push(problem('flag', 'Company name missing', [], 'The file does not give a company name.',
      { filed: 'No company name', shown: '"Unnamed company"' }));
  }

  // a. Clean each row. Rows we can't use are left out, with the reason.
  let filings = [];
  const leftOut = [];
  file.rows.forEach((row, i) => {
    const f = cleanRow(row, i + 1, leftOut);
    if (f) filings.push(f);
  });
  for (const r of leftOut) {
    problems.push(problem('flag', 'Row left out', r.id ? [r.id] : [],
      `Row ${r.row}${r.id ? ` (${r.id})` : ''} was left out: ${r.reason}.`,
      { fy: r.fy, filed: r.asWritten, shown: 'Not used' }));
  }

  filings = removeDuplicates(filings, problems);    // b. after cleaning, so "29/10/2019" equals "2019-10-29"
  sortByDate(filings, problems);                     // c.
  const accounts = pickAccounts(filings, problems);  // d. one set of accounts per year
  fixUnitMistakes(accounts, filings, problems);      // e. lakhs typed instead of crores
  const years = buildYears(filings, accounts, leftOut);   // f. every year, gaps included
  for (const check of CHECKS) check({ filings, years, leftOut, problems });   // g. report-only checks (checks.js)

  problems.sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));
  return {
    company: file.company || 'Unnamed company',
    note: file.note,
    rowsInFile: file.rows.length,
    filings,      // every usable filing, in date order
    merged: filings.reduce((n, f) => n + (f.copies ? f.copies - 1 : 0), 0),   // duplicate rows counted once
    leftOut,      // rows that could not be used: { row, id, form, fy, reason, asWritten }
    years,        // one entry per financial year, first to last
    problems,     // what we found and what we did
    summary: summarise(filings, years),
  };
}

// ---------- 3. Clean one row ----------

// Returns a clean filing, or null when the row can't be used (the reason goes into leftOut).
function cleanRow(row, rowNo, leftOut) {
  let id = '', form = '', fy = null;   // filled in as we go, so leaveOut can report them
  const leaveOut = reason => {
    leftOut.push({ row: rowNo, id, form, fy, reason, asWritten: rowText(row) });
    return null;
  };
  if (!row || typeof row !== 'object' || Array.isArray(row)) return leaveOut('it is empty or not a filing');

  id = cleanText(row.id);
  form = matchForm(row.form);
  // Accounts and annual returns say which year they cover. Read it first, so a row left out for any
  // reason still says which year it was for ("in the file, but could not be used", not "missing").
  if (form === 'Accounts' || form === 'Annual return') fy = readFY(row.financial_year);
  if (!id) return leaveOut('it has no reference number ("id")');
  if (!form) return leaveOut('it does not say what kind of filing it is ("form")');
  const date = readDate(row.filed);
  if (!date.iso) return leaveOut(`its date is missing or not a real date (${show(row.filed)})`);

  // Financial year (April to March). Accounts and annual returns are filed after their year ends,
  // so they must say which year they cover. Other filings belong to the year of their filing date.
  if (form === 'Accounts' || form === 'Annual return') {
    if (!fy) return leaveOut(`it does not give a valid financial year (${show(row.financial_year)})`);
    if (date.iso <= fyEnd(fy)) return leaveOut(`it is dated ${dateText(date.iso)}, before the ${fy} year it covers had ended`);
  } else {
    fy = fyOfDate(date.iso);
  }

  const f = {
    id, form, fy, row: rowNo,
    known: FORMS.includes(form),        // false = a kind of filing this page doesn't know
    filed: date.iso,                    // cleaned date, "YYYY-MM-DD"
    filedAsWritten: String(row.filed),  // exactly as in the file
    dateStyle: date.style,
    dateSwapped: date.swapped,
    raw: row,                           // the original row, for "as filed" values
  };

  // Fields that depend on the kind of filing
  if (form === 'Accounts') {
    const unit = readUnit(row.unit);
    if (!unit) return leaveOut(`its money unit is unknown (${show(row.unit)})`);
    if (!isNumber(row.revenue) || !isNumber(row.profit)) return leaveOut('revenue or profit is missing or not a number');
    if (row.revenue < 0) return leaveOut('revenue is below zero');
    f.unit = unit;
    f.revenue = Math.round(row.revenue * UNIT_SIZE[unit]);   // whole rupees (6.38 × 1e7 is not exact)
    f.profit = Math.round(row.profit * UNIT_SIZE[unit]);
    f.revised = /revised/i.test(String(row.note ?? ''));
  } else if (form === 'Annual return') {
    if (!isCount(row.shareholders)) return leaveOut('number of shareholders is missing or not a whole number');
    f.shareholders = row.shareholders;
  } else if (form === 'Share allotment') {
    if (!isCount(row.shares) || !isNumber(row.raised_inr)) return leaveOut('number of shares or amount raised is missing');
    f.shares = row.shares;
    f.raised = row.raised_inr;
  } else if (form === 'Loan registered' || form === 'Loan repaid') {
    if (!cleanText(row.lender) || !isNumber(row.amount_inr)) return leaveOut('lender or amount is missing');
    f.lender = cleanText(row.lender);
    f.amount = row.amount_inr;
  } else if (form === 'Director left' || form === 'Director joined') {
    if (!cleanText(row.name)) return leaveOut('the director\'s name is missing');
    f.name = cleanText(row.name);
  } else if (form === 'Incorporation') {
    f.directors = Array.isArray(row.directors) ? row.directors.map(cleanText).filter(Boolean) : [];
    f.capital = isNumber(row.capital_inr) ? row.capital_inr : null;
  }
  return f;
}

// ---------- 4. Duplicates ----------

// Same id + same details = one filing typed twice: keep the first copy.
// Same id + different details = suspicious: keep both and flag it.
function removeDuplicates(filings, problems) {
  const kept = [];
  const firstById = new Map();
  for (const f of filings) {
    const first = firstById.get(f.id);
    if (!first) {
      firstById.set(f.id, f);
      kept.push(f);
    } else if (sameDetails(first, f)) {
      first.copies = (first.copies || 1) + 1;
      const dates = first.filedAsWritten !== f.filedAsWritten
        ? ` The dates are written differently ("${first.filedAsWritten}" and "${f.filedAsWritten}") but mean the same day.` : '';
      problems.push(problem('fixed', 'Duplicate row removed', [f.id],
        `${f.id} appears twice with the same details (rows ${first.row} and ${f.row}).${dates} It is counted once.`,
        { fy: f.fy, filed: `Rows ${first.row} and ${f.row}, same details`, shown: 'Counted once' }));
    } else {
      kept.push(f);
      problems.push(problem('flag', 'Two different filings share one reference number', [f.id],
        `${f.id} is used by two filings with different details (rows ${first.row} and ${f.row}). Both are shown; check which is right.`,
        { fy: f.fy, filed: `Rows ${first.row} and ${f.row}, different details`, shown: 'Both, as filed' }));
    }
  }
  return kept;
}

// Compare two rows, using the cleaned date instead of how the date was written.
function sameDetails(a, b) {
  const key = f => {
    const copy = { ...f.raw, filed: f.filed };
    return JSON.stringify(copy, Object.keys(copy).sort());
  };
  return key(a) === key(b);
}

// ---------- 5. Date order ----------

function sortByDate(filings, problems) {
  const late = [];   // rows listed after a row with a later date
  for (let i = 1; i < filings.length; i++) {
    if (filings[i].filed < filings[i - 1].filed) late.push([filings[i], filings[i - 1]]);
  }
  if (late.length) {
    const examples = late.slice(0, 3).map(([f, before]) => `${f.id} is listed after ${before.id} but was filed earlier`);
    problems.push(problem('fixed', 'Rows were not in date order', late.slice(0, 3).map(([f]) => f.id),
      `The file is out of date order in ${late.length} place${late.length > 1 ? 's' : ''} (${examples.join('; ')}${late.length > 3 ? '; …' : ''}). The page sorts filings by date.`,
      { filed: `Out of date order in ${late.length} place${late.length > 1 ? 's' : ''}`, shown: 'Sorted by filing date' }));
  }
  filings.sort((a, b) => a.filed.localeCompare(b.filed) || a.row - b.row);
}

// ---------- 6. One set of accounts per year ----------

// If a year has two Accounts filings, use the one marked "Revised" (or else the later one)
// and keep the other attached as .replaces, so the page can show what changed.
function pickAccounts(filings, problems) {
  const byYear = new Map();
  for (const f of filings) {   // already in date order
    if (f.form !== 'Accounts') continue;
    const other = byYear.get(f.fy);
    if (!other) {
      byYear.set(f.fy, f);
      continue;
    }
    const use = other.revised && !f.revised ? other : f;
    const old = use === f ? other : f;
    use.replaces = old;
    byYear.set(f.fy, use);
    const onlyRevised = use.revised && !old.revised;
    const marked = use.revised ? 'both are' : 'neither is';
    const why = onlyRevised ? 'it is marked "Revised"'
      : use.filed > old.filed ? `it was filed later (${marked} marked "Revised")`
        : `it comes later in the file (${marked} marked "Revised", and both have the same date)`;
    const name = a => (old.id === use.id ? `${a.id}, row ${a.row}` : a.id);   // same id twice: tell them apart by row
    problems.push(problem(onlyRevised ? 'fixed' : 'flag', 'Accounts filed twice for one year', [...new Set([old.id, use.id])],
      `${f.fy} has two sets of accounts. Using ${name(use)} (${dateText(use.filed)}) because ${why}; ` +
      `${name(old)} (${dateText(old.filed)}) is kept for reference. ` +
      `Change: revenue ${change(use.revenue - old.revenue)}, profit ${change(use.profit - old.profit)}.`,
      { fy: f.fy, filed: `${name(old)}: ${filedFigures(old)}; ${name(use)}: ${filedFigures(use)}`, shown: `${name(use)}: revenue ${money(use.revenue)}, profit ${money(use.profit)}` }));
  }
  return [...byYear.values()].sort((a, b) => a.fy.localeCompare(b.fy));
}

// ---------- 7. Lakhs typed instead of crores (or the reverse) ----------

// That mistake makes a year look about 100× too small (or too big). We correct a year only if:
//   - it has a year with accounts on both sides (so never the first or last year),
//   - its revenue AND profit, as filed, are each more than FAR_OFF× away from both neighbours,
//   - after ×100 (or ÷100) both are within CLOSE× of both neighbours,
//   - its margin (profit ÷ revenue, the same in any unit) is within MARGIN_POINTS of both neighbours' margins,
//   - the change is lakhs → crores or crores → lakhs,
//   - and the year before was not just flagged by this rule (a flagged year can't be used to check the next one).
// Anything else that looks far off is only flagged, and shown as filed.
function fixUnitMistakes(accounts, filings, problems) {
  const flagged = new Set();   // years flagged below; each is no yardstick for the year after it
  for (let i = 1; i < accounts.length - 1; i++) {
    const before = accounts[i - 1], year = accounts[i], after = accounts[i + 1];
    if (apart(year.revenue, before.revenue) <= FAR_OFF || apart(year.revenue, after.revenue) <= FAR_OFF) continue;

    const factor = year.revenue < before.revenue ? 100 : 1 / 100;
    const newUnit = factor === 100 ? 'crores' : 'lakhs';
    const fits = [before, after].every(n =>
      apart(year.profit, n.profit) > FAR_OFF &&
      apart(year.revenue * factor, n.revenue) <= CLOSE &&
      apart(year.profit * factor, n.profit) <= CLOSE);
    // A wrong unit changes revenue and profit by the same factor, so the margin stays the same. A real bad year
    // usually changes it (rent and salaries don't shrink with sales), so the margin must match both neighbours.
    const marginFits = [before, after].every(n => Math.abs(margin(year) - margin(n)) <= MARGIN_POINTS / 100);
    const isLakhCroreMixUp = (year.unit === 'lakhs' && newUnit === 'crores') || (year.unit === 'crores' && newUnit === 'lakhs');
    const canFix = fits && marginFits && isLakhCroreMixUp;

    if (canFix && !flagged.has(before)) {
      year.asFiled = { unit: year.unit, revenue: year.revenue, profit: year.profit };   // in rupees
      year.revenue = Math.round(year.revenue * factor);
      year.profit = Math.round(year.profit * factor);
      year.unitUsed = newUnit;
      problems.push(problem('fixed', 'Money unit looks wrong (lakhs vs crores)', [year.id],
        explainUnitFix(year, before, after, filings),
        { fy: year.fy, filed: filedFigures(year), shown: `Revenue ${money(year.revenue)}, profit ${money(year.profit)}` }));
    } else if (canFix) {
      // It would be corrected, but the year before was just flagged, so it can't be used to check this one.
      // Not added to `flagged`: its own figures may well be right, so the next year can still be checked against it.
      problems.push(problem('flag', 'Figures look far off from the years around them', [year.id],
        `${year.fy} (${year.id}): revenue of ${money(year.revenue)} is more than ${FAR_OFF}× away from both ` +
        `${before.fy} and ${after.fy} as filed, but ${before.fy} is flagged itself, so it can't be used to check this year. ` +
        'The figures are shown as filed. Check the original filing.',
        { fy: year.fy, filed: filedFigures(year), shown: 'As filed, with this warning' }));
    } else if (fits && isLakhCroreMixUp) {
      // Only the margin is off: this may be a real change, so it is shown as filed, and we say why
      flagged.add(year);
      problems.push(problem('flag', 'Figures look far off from the years around them', [year.id],
        `${year.fy} (${year.id}): revenue of ${money(year.revenue)} is more than ${FAR_OFF}× away from both ` +
        `${before.fy} and ${after.fy}. Read as ${newUnit}, the amounts would fit, but profit is ${percent(margin(year))} ` +
        `of revenue, against ${percent(margin(before))} and ${percent(margin(after))} in those years, so it may be a real ` +
        'change, not a wrong unit. The figures are shown as filed. Check the original filing.',
        { fy: year.fy, filed: filedFigures(year), shown: 'As filed, with this warning' }));
    } else {
      flagged.add(year);
      problems.push(problem('flag', 'Figures look far off from the years around them', [year.id],
        `${year.fy} (${year.id}): revenue of ${money(year.revenue)} is more than ${FAR_OFF}× away from both ` +
        `${before.fy} and ${after.fy}, but changing the unit does not make both revenue and profit fit, ` +
        'so the figures are shown as filed. Check the original filing.',
        { fy: year.fy, filed: filedFigures(year), shown: 'As filed, with this warning' }));
    }
  }

  // The first and last years have only one neighbour, so we can only warn (after any fix above).
  const n = accounts.length;
  const ends = n >= 3 ? [[0, 1], [n - 1, n - 2]] : n === 2 ? [[1, 0]] : [];
  for (const [i, j] of ends) {
    const year = accounts[i], next = accounts[j];
    if (apart(year.revenue, next.revenue) > FAR_OFF) {
      problems.push(problem('flag', 'Figures look far off from the year next to them', [year.id],
        `${year.fy} (${year.id}): revenue of ${money(year.revenue)} is more than ${FAR_OFF}× away from ` +
        `${next.fy} (${money(next.revenue)}). With only one year to compare, we can't tell which one is wrong, ` +
        'so both are shown as filed.',
        { fy: year.fy, filed: filedFigures(year), shown: 'As filed, with this warning' }));
    }
  }
}

// Explain a unit fix in plain words. Each reason is added only if it is true for this file.
function explainUnitFix(year, before, after, filings) {
  const raw = year.raw;
  const sizeWord = year.unitUsed === 'crores' ? 'smaller' : 'bigger';
  const text = [
    `${year.fy} (${year.id}) gives revenue ${raw.revenue} and profit ${raw.profit} in ${year.asFiled.unit}. ` +
    `We read them as ${year.unitUsed}: revenue ${money(year.revenue)}, profit ${money(year.profit)}.`,
    `As filed, revenue would be ${Math.round(apart(year.asFiled.revenue, before.revenue))}× ${sizeWord} than ${before.fy} ` +
    `and ${Math.round(apart(year.asFiled.revenue, after.revenue))}× ${sizeWord} than ${after.fy}; ` +
    `read as ${year.unitUsed} they sit close to both (${money(before.revenue)} and ${money(after.revenue)}).`,
  ];

  // Reason 2: the margin matches both neighbours (the rule only fixes when it does), so both numbers share one unit.
  text.push(`Profit is ${percent(margin(year))} of revenue either way, in line with the years around it ` +
    `(${percent(margin(before))} and ${percent(margin(after))}), so both numbers share one unit and it is the unit label that looks wrong.`);

  // Reason 3: the numbers are written like the other unit's numbers (count of decimal places).
  const places = x => (String(x).split('.')[1] || '').length;   // 8.91 → 2
  const placesIn = unit => filings
    .filter(f => f.form === 'Accounts' && f !== year && f.unit === unit)
    .flatMap(f => [places(f.raw.revenue), places(f.raw.profit)]);
  const mine = places(raw.revenue);
  const sameUnit = placesIn(year.asFiled.unit), otherUnit = placesIn(year.unitUsed);
  if (places(raw.profit) === mine && mine > 0 && sameUnit.length && otherUnit.length &&
      !sameUnit.includes(mine) && otherUnit.every(p => p === mine)) {
    text.push(`Other figures in ${year.asFiled.unit} in this file never have ${mine} decimal places, ` +
      `but the figures in ${year.unitUsed} do, and so do these.`);
  }

  text.push('The figures as filed are shown next to the corrected ones.');
  return text.join(' ');
}

// Profit as a share of revenue: 0.086 means 8.6%. It is the same in any unit.
function margin(a) {
  return a.profit / a.revenue;
}

// How many times apart two amounts are, ignoring sign: apart(10, 1000) = 100.
function apart(a, b) {
  const x = Math.abs(a), y = Math.abs(b);
  if (x === y) return 1;
  if (x === 0 || y === 0) return Infinity;
  return Math.max(x, y) / Math.min(x, y);
}

// ---------- 8. Every financial year, first to last ----------

// One entry per year, including years with nothing in them. Missing figures are null, never 0.
function buildYears(filings, accounts, leftOut) {
  if (!filings.length) return [];
  const starts = filings.map(f => fyStartYear(f.fy));
  const first = Math.min(...starts), last = Math.max(...starts);
  const years = [];
  for (let y = first; y <= last; y++) {
    const fy = fyLabel(y);
    const acc = accounts.find(a => a.fy === fy) || null;
    const ret = filings.find(f => f.form === 'Annual return' && f.fy === fy);
    years.push({
      fy,
      accounts: acc,                                    // the Accounts filing used (null = none)
      revenue: acc ? acc.revenue : null,                // rupees
      profit: acc ? acc.profit : null,                  // rupees, below 0 = loss
      margin: acc && acc.revenue > 0 ? acc.profit / acc.revenue : null,
      growth: null,                                     // revenue change from the year before (set below)
      shareholders: ret ? ret.shareholders : null,
      unusable: leftOut.filter(r => r.form === 'Accounts' && r.fy === fy).map(r => r.row),   // this year's accounts rows that were left out
      events: filings.filter(f => f.fy === fy && f.form !== 'Accounts'),
    });
  }
  // Growth only from the year just before. Never across a missing year,
  // and never from a short first year (a 9-month year makes the next year look too good).
  const inc = filings.find(f => f.form === 'Incorporation');
  const shortYear = firstYearMonths(inc, accounts) === null ? null : accounts[0].fy;
  for (let i = 1; i < years.length; i++) {
    const before = years[i - 1], now = years[i];
    if (before.revenue && now.revenue !== null && before.fy !== shortYear) {
      now.growth = (now.revenue - before.revenue) / before.revenue;
    }
  }
  return years;
}

// ---------- 9. Headline numbers for the top of the page ----------

function summarise(filings, years) {
  const withAccounts = years.filter(y => y.accounts);
  const inc = filings.find(f => f.form === 'Incorporation');
  const shortFirstYear = firstYearMonths(inc, withAccounts);
  const base = shortFirstYear ? withAccounts[1] : withAccounts[0];   // first FULL year with accounts
  const latest = withAccounts[withAccounts.length - 1];

  // Directors: those at incorporation, then joins and exits in date order.
  let directors = inc ? [...inc.directors] : [];
  for (const f of filings) {
    if (f.form === 'Director joined' && !directors.includes(f.name)) directors.push(f.name);
    if (f.form === 'Director left') directors = directors.filter(name => name !== f.name);
  }
  const lastReturn = filings.filter(f => f.form === 'Annual return').pop();

  return {
    latest: latest || null,                         // latest year with accounts
    base: base || null,                             // first full year with accounts
    growth: base && latest && base !== latest && base.revenue > 0 ? latest.revenue / base.revenue : null,
    firstYearMonths: shortFirstYear,                // null if the first year was a full year
    lossYears: withAccounts.filter(y => y.profit < 0).map(y => y.fy),
    yearsWithAccounts: withAccounts.length,
    yearsCovered: years.length,
    directors,                                      // as per the filings in these records
    shareholders: lastReturn ? { count: lastReturn.shareholders, fy: lastReturn.fy } : null,
    incorporated: inc ? inc.filed : null,
    lastFiled: filings.length ? filings[filings.length - 1].filed : null,
  };
}

// ---------- Small helpers ----------

function readUnit(value) {      // "Lakhs", "lakh", "lacs" → "lakhs"; unknown → null
  const word = String(value ?? '').trim().toLowerCase().replace(/s$/, '');
  return { rupee: 'rupees', lakh: 'lakhs', lac: 'lakhs', crore: 'crores' }[word] || null;
}

function matchForm(value) {     // "annual RETURN" → "Annual return"; unknown kinds are kept as written
  const text = cleanText(value);
  if (!text) return null;
  return FORMS.find(name => name.toLowerCase() === text.toLowerCase()) || text;
}

function cleanText(value) {     // trims and squeezes spaces; numbers are allowed (ids)
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function isNumber(value) { return typeof value === 'number' && Number.isFinite(value); }   // "12", null, "" are not
function isCount(value) { return Number.isInteger(value) && value > 0; }


// A left-out row as written, one field per line so it reads well on a phone:
//   id: "B04"
//   unit: "thousands"
// Text keeps its quotes, so "71.2" (text) and 71.2 (a number) look different.
function rowText(row) {
  if (row === undefined) return 'nothing';
  if (!row || typeof row !== 'object' || Array.isArray(row)) return clip(JSON.stringify(row));
  const lines = Object.entries(row).map(([key, value]) => `${clip(key, 40)}: ${clip(JSON.stringify(value))}`);
  if (!lines.length) return '(no fields)';
  return lines.length > 12 ? [...lines.slice(0, 12), `…and ${lines.length - 12} more fields`].join('\n') : lines.join('\n');
}

function clip(text, max = 80) {   // long text is cut short, with "…"
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function show(value) {          // a value inside an error message, kept short
  if (value === undefined || value === null || value === '') return 'empty';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return `"${text.length > 40 ? text.slice(0, 40) + '…' : text}"`;
}
