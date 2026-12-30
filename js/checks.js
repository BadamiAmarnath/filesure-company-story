// checks.js: checks that only report problems. They never change the data.
// To add a check: write a function that gets { filings, years, leftOut, problems } and add it to CHECKS.

import { money, dateText } from './format.js';
import { daysBetween, firstYearMonths, fyStartYear } from './dates.js';

const QUIET_MONTHS = 18;   // no filings at all for longer than this → the file may be incomplete

export const CHECKS = [
  checkDateStyles,
  checkMixedUnits,
  checkLoans,
  checkMissingAccounts,
  checkMissingReturns,
  checkQuietPeriods,
  checkCapital,
  checkFirstYear,
  checkUnknownForms,
];

// One problem = its type, a short title, the filing ids involved and a plain-English explanation.
// Extra fields: fy = the financial year it belongs to (if any),
//               filed = what the file says, shown = what the page shows instead (for "As filed / We show").
// Types: fixed, flag, gap, check (see clean.js).
export function problem(type, title, ids, detail, { fy = null, filed = '', shown = '' } = {}) {
  return { type, title, ids, detail, fy, filed, shown };
}

// Dates written day/month/year are read day first (Indian style).
function checkDateStyles({ filings, problems }) {
  for (const f of filings) {
    if (f.dateStyle === 'day-first') {
      problems.push(problem('fixed', 'Date written in a different style', [f.id],
        `${f.id} writes its date as "${f.filedAsWritten}" (day/month/year). Read as ${dateText(f.filed)}.`,
        { fy: f.fy, filed: `"${f.filedAsWritten}"`, shown: dateText(f.filed) }));
    }
    if (f.dateStyle === 'ambiguous') {
      problems.push(problem('flag', 'Date could be read two ways', [f.id],
        `${f.id} writes its date as "${f.filedAsWritten}", which could be ${dateText(f.filed)} or ${dateText(f.dateSwapped)}. ` +
        `Read day first (Indian style) as ${dateText(f.filed)}; check the original.`,
        { fy: f.fy, filed: `"${f.filedAsWritten}"`, shown: `${dateText(f.filed)} (read day first)` }));
    }
  }
}

// Accounts in different units (rupees, lakhs, crores) are all converted to rupees.
function checkMixedUnits({ filings, problems }) {
  const accounts = filings.filter(f => f.form === 'Accounts');
  const units = [...new Set(accounts.map(a => a.unit))];
  if (units.length < 2) return;
  const list = units.map(u => `${u} (${[...new Set(accounts.filter(a => a.unit === u).map(a => a.fy))].join(', ')})`);
  problems.push(problem('fixed', 'Accounts use different money units', [],
    `The accounts are not all in the same unit: ${list.join('; ')}. Every figure was converted to rupees, then shown in lakh or crore.`,
    { filed: units.join(', '), shown: 'All in rupees, shown as lakh or crore' }));
}

// A repayment must come after its loan. The file has no loan number, so we match lender and amount.
function checkLoans({ filings, problems }) {
  const loans = filings.filter(f => f.form === 'Loan registered');
  for (const paid of filings.filter(f => f.form === 'Loan repaid')) {
    const loan = loans.find(l => l.lender === paid.lender && l.amount === paid.amount);
    if (!loan) {
      problems.push(problem('flag', 'Repayment of a loan not in these records', [paid.id],
        `${paid.id} records repayment of a ${money(paid.amount)} loan from ${paid.lender}, but no matching loan is registered in these records.`,
        { fy: paid.fy, filed: `Repayment dated ${dateText(paid.filed)}`, shown: 'As filed, with this warning' }));
      continue;
    }
    paid.loanId = loan.id;   // lets the page show the repayment under its loan
    if (paid.filed < loan.filed) {
      problems.push(problem('flag', 'Repayment dated before the loan was registered', [loan.id, paid.id],
        `${paid.id} records repayment of a ${money(paid.amount)} loan from ${paid.lender}, dated ${dateText(paid.filed)}: ` +
        `${daysBetween(paid.filed, loan.filed)} days before that loan was registered (${loan.id}, ${dateText(loan.filed)}). ` +
        'Either this date is wrong, or the repayment is for a different loan that is not in these records ' +
        '(the file has no loan number, so we matched lender and amount). ' +
        'Whether this loan has been repaid can\'t be confirmed from these records. The date is shown as filed.',
        { fy: paid.fy, filed: `Repayment ${dateText(paid.filed)}, loan registered ${dateText(loan.filed)}`, shown: 'Both dates as filed, with this warning' }));
    }
  }
}

// Years with no accounts, between the first and last year that have them.
function checkMissingAccounts({ years, leftOut, problems }) {
  const has = years.map(y => Boolean(y.accounts));
  const first = has.indexOf(true), last = has.lastIndexOf(true);
  for (const y of years.slice(first, last + 1)) {
    if (y.accounts) continue;
    const unusable = leftOut.find(r => r.form === 'Accounts' && r.fy === y.fy);   // in the file, but broken
    const what = unusable
      ? `The ${y.fy} accounts could not be used (row ${unusable.row} was left out: ${unusable.reason}).`
      : `There are no accounts for ${y.fy} in these records.`;
    problems.push(problem('gap', 'No accounts for a year', [],
      `${what} The charts leave this year empty (not zero), and no growth is worked out across the gap.`,
      { fy: y.fy, filed: unusable ? `Row ${unusable.row}, which could not be used` : 'Nothing in these records', shown: 'An empty year, not zero' }));
  }
}

// Annual returns (they give the number of shareholders) are expected every year.
function checkMissingReturns({ filings, years, leftOut, problems }) {
  const range = years.slice(0, years.map(y => Boolean(y.accounts)).lastIndexOf(true) + 1);
  const missing = range.filter(y => !y.events.some(f => f.form === 'Annual return'));
  if (!range.length || !missing.length) return;
  const have = range.length - missing.length;
  // A return that is in the file but was left out is not "missing": say so separately
  const unusable = missing.filter(y => leftOut.some(r => r.form === 'Annual return' && r.fy === y.fy));
  const absent = missing.filter(y => !unusable.includes(y));
  const usable = unusable.length ? 'usable ' : '';
  let detail = have
    ? `Annual returns (they give the number of shareholders) are in these records for only ${have} of ${range.length} years.`
    : `There are no ${usable}annual returns (they give the number of shareholders) in these records.`;
  if (absent.length) detail += ` Not in these records: ${absent.map(y => y.fy).join(', ')}. This does not prove they were not filed.`;
  if (unusable.length) detail += ` In the file, but could not be used: ${unusable.map(y => y.fy).join(', ')} (see "Row left out").`;

  // Returns usually come in late November after the year ends. If the file stops before then,
  // the latest year's return may simply not have been filed yet.
  const latest = range[range.length - 1];
  const lastFiled = filings[filings.length - 1].filed;
  if (absent.includes(latest) && lastFiled < `${fyStartYear(latest.fy) + 1}-11-30`) {
    detail += ` The file ends on ${dateText(lastFiled)}, so the ${latest.fy} return may simply have been filed later.`;
  }
  problems.push(problem('gap', 'Annual returns missing for some years', [], detail,
    { filed: `${usable ? 'Usable returns' : 'Returns'} for ${have} of ${range.length} years`, shown: 'Missing years left empty' }));
}

// A long stretch with no filings of any kind suggests the file is incomplete.
function checkQuietPeriods({ filings, problems }) {
  for (let i = 1; i < filings.length; i++) {
    const a = filings[i - 1], b = filings[i];
    const months = daysBetween(a.filed, b.filed) / (365 / 12);
    if (months > QUIET_MONTHS) {
      problems.push(problem('gap', 'Long period with no filings', [a.id, b.id],
        `No filings of any kind between ${dateText(a.filed)} (${a.id}) and ${dateText(b.filed)} (${b.id}), ` +
        `about ${Math.round(months)} months. The file may be incomplete for this period.`,
        { filed: `Nothing between ${dateText(a.filed)} and ${dateText(b.filed)}`, shown: 'Nothing filled in' }));
    }
  }
}

// New shares can only be issued within authorised capital. If these records never show
// authorised capital being increased, point it out gently; it may simply be missing.
function checkCapital({ filings, problems }) {
  const inc = filings.find(f => f.form === 'Incorporation' && f.capital !== null);
  const capitalChange = filings.some(f => /capital/i.test(f.form));
  if (!inc || capitalChange) return;
  for (const a of filings.filter(f => f.form === 'Share allotment')) {
    const shares = a.shares.toLocaleString('en-IN');
    problems.push(problem('check', 'Point to check: authorised capital', [inc.id, a.id],
      `${a.id} records ${shares} new shares issued for ${money(a.raised)} (${dateText(a.filed)}). ` +
      'A company can only issue shares up to its authorised capital. ' +
      `The only capital figure here is ${money(inc.capital)} at incorporation (${inc.id}), and the file does not say ` +
      'whether that is authorised or paid-up capital, or the face value of each share. ' +
      'Only face value counts towards authorised capital, not the full amount paid. ' +
      'No filing that increases authorised capital appears in these records; it may simply be missing from this file. ' +
      'Worth checking the company\'s capital history.',
      { fy: a.fy, filed: `Capital ${money(inc.capital)} at incorporation; ${shares} shares for ${money(a.raised)}`, shown: 'A point to check, not a conclusion' }));
  }
}

// A short first year makes growth look bigger than it was.
function checkFirstYear({ filings, years, problems }) {
  const inc = filings.find(f => f.form === 'Incorporation');
  const months = firstYearMonths(inc, years.filter(y => y.accounts));
  if (months === null) return;
  problems.push(problem('check', 'First year is shorter than 12 months', [inc.id],
    `The incorporation filing is dated ${dateText(inc.filed)}, so the first financial year (${inc.fy}) ` +
    `covers only about ${months.toFixed(1)} months. Growth is measured from the first full year instead.`,
    { fy: inc.fy, filed: `Incorporation filed ${dateText(inc.filed)}`, shown: 'Growth measured from the first full year' }));
}

// Kinds of filing this page doesn't know are kept and shown as they are.
function checkUnknownForms({ filings, problems }) {
  for (const f of filings.filter(f => !f.known)) {
    problems.push(problem('check', 'Unknown kind of filing', [f.id],
      `${f.id}: "${f.form}" is not a kind of filing this page knows, so it is shown as it is.`,
      { fy: f.fy, filed: `"${f.form}"`, shown: 'Listed as it is' }));
  }
}
