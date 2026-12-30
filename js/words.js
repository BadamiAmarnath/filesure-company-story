// words.js: the sentences on the page, built from the cleaned data.
// No page code here, so the tests can check the wording.
// Rules we follow: say "in these records", "filed on" (not "happened on"), never fill a gap, never guess.

import { money, exact, percent, timesText, dateText, asFiledText } from './format.js';

// The four kinds of problem, in the order the page shows them, and the rule we follow for each.
export const TYPES = {
  fixed: { label: 'Fixed', rule: 'We corrected these because the evidence was strong. The original is still shown.' },
  flag: { label: 'Flagged', rule: 'The right value can\'t be known, so we show what was filed, with a warning.' },
  gap: { label: 'Missing', rule: 'Not in these records. We never fill gaps in.' },
  check: { label: 'To check', rule: 'Not an error, but worth knowing or checking.' },
};

// ["a", "b", "c"] → "a, b and c"
export function listText(items) {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

// (1, "filing") → "1 filing", (2, "filing") → "2 filings"
export function plural(n, word, many = `${word}s`) {
  return `${n.toLocaleString('en-IN')} ${n === 1 ? word : many}`;
}

// [3] → "row 3", [3, 7] → "rows 3 and 7"
export function rowsText(rows) {
  return `${rows.length === 1 ? 'row' : 'rows'} ${listText(rows.map(String))}`;
}

// ---------- The one-minute summary ----------

// { lead, more: [sentences] }. Every sentence is checked against the data before it is written.
export function summaryText(story) {
  const s = story.summary;
  const withAccounts = story.years.filter(y => y.accounts);
  const more = [];

  let lead;
  if (!s.latest) {
    lead = 'These records have no usable accounts, so there are no revenue or profit figures to show.';
  } else if (s.growth === null) {
    lead = `Revenue was ${money(s.latest.revenue)} in ${s.latest.fy}, the latest year with accounts in these records.`;
  } else if (s.growth >= 1) {
    // The growth figure ("11.7 times") is the third key figure, so this sentence gives the two amounts only
    lead = `Revenue grew from ${money(s.base.revenue)} in ${s.base.fy}${s.firstYearMonths ? ', its first full year,' : ''} ` +
      `to ${money(s.latest.revenue)} in ${s.latest.fy}.`;
  } else {
    lead = `Revenue fell from ${money(s.base.revenue)} in ${s.base.fy} to ${money(s.latest.revenue)} in ${s.latest.fy}.`;
  }

  if (s.latest) {
    // Profit record, in the years we have accounts for
    const n = withAccounts.length;
    const profitYears = withAccounts.filter(y => y.profit > 0);
    const lossYears = withAccounts.filter(y => y.profit < 0).map(y =>
      (y === withAccounts[0] && s.firstYearMonths ? `${y.fy} (a short first year of ${s.firstYearMonths.toFixed(1)} months)` : y.fy));
    if (n > 1 && !lossYears.length) more.push(`It made a profit in all ${n} years we have accounts for.`);
    else if (n > 1 && !profitYears.length) more.push(`It made a loss in all ${n} years we have accounts for.`);
    else if (n > 1) {
      more.push(`It made a profit in ${profitYears.length} of the ${n} years we have accounts for. ` +
        `${lossYears.length === 1 ? 'Its loss year was' : 'Its loss years were'} ${listText(lossYears)}.`);
    }
    // The latest year
    if (s.latest.margin !== null) {
      more.push(s.latest.profit < 0
        ? `In ${s.latest.fy} it made a loss of ${money(-s.latest.profit)}.`
        : `In ${s.latest.fy}, profit was ${percent(s.latest.margin)} of revenue.`);
    }
    // Years with no accounts (between the first and last year that have them). Accounts that are
    // in the file but could not be used are not called missing.
    const first = story.years.indexOf(withAccounts[0]), last = story.years.indexOf(s.latest);
    const empty = story.years.slice(first, last + 1).filter(y => !y.accounts);
    const absent = empty.filter(y => !y.unusable.length).map(y => y.fy);
    const unusable = empty.filter(y => y.unusable.length).map(y => y.fy);
    if (absent.length) more.push(`There are no accounts for ${listText(absent)} in these records.`);
    if (unusable.length) {
      more.push(`The accounts for ${listText(unusable)} are in the file but could not be used, so ${unusable.length === 1 ? 'that year is' : 'those years are'} left empty.`);
    }
  }

  const events = eventsSentence(story);
  if (events) more.push(events);
  return { lead, more };
}

// "These records also show a share allotment that raised ₹45 lakh, …" Built from counts only.
export function eventsSentence(story) {
  const of = form => story.filings.filter(f => f.form === form);
  const total = (list, key) => list.reduce((sum, f) => sum + f[key], 0);
  const parts = [];

  const allotments = of('Share allotment');
  if (allotments.length === 1) parts.push(`a share allotment that raised ${money(allotments[0].raised)}`);
  if (allotments.length > 1) parts.push(`${allotments.length} share allotments (${money(total(allotments, 'raised'))} raised in all)`);

  const loans = of('Loan registered');
  if (loans.length === 1) parts.push(`a ${money(loans[0].amount)} loan registered with ${loans[0].lender}`);
  if (loans.length > 1) parts.push(`${loans.length} loans registered (${money(total(loans, 'amount'))} in all)`);

  const joined = of('Director joined').length, left = of('Director left').length;
  const directors = n => (n === 1 ? 'a director' : `${n} directors`);
  if (joined === 1 && left === 1) parts.push('a change of director (one left, one joined)');
  else if (joined && left) parts.push(`director changes (${joined} joined, ${left} left)`);
  else if (joined) parts.push(`${directors(joined)} joining`);
  else if (left) parts.push(`${directors(left)} leaving`);

  return parts.length ? `These records also show ${listText(parts)}.` : '';
}

// The three key figures under the lead sentence: [{ label, value, note }]
export function keyFigures(story) {
  const { latest, base, growth, firstYearMonths } = story.summary;
  if (!latest) {
    const none = { value: '—', note: 'No usable accounts in these records' };
    return [{ label: 'Revenue', ...none }, { label: 'Profit', ...none }, { label: 'Revenue growth', ...none }];
  }
  const a = latest.accounts;
  const filed = value => asFiledText(value, a.unit);   // the latest year is never unit-corrected (only middle years are)
  return [
    { label: `Revenue, ${latest.fy}`, value: money(latest.revenue), note: `${filed(a.raw.revenue)} as filed` },
    {
      label: `${latest.profit < 0 ? 'Loss' : 'Profit'}, ${latest.fy}`,
      value: money(latest.profit),
      note: latest.margin === null ? `${filed(a.raw.profit)} as filed` : `${percent(latest.margin)} of revenue, ${filed(a.raw.profit)} as filed`,
    },
    growth === null
      ? { label: 'Revenue growth', value: '—', note: 'Needs accounts for at least two full years' }
      : {
        label: `Revenue, ${latest.fy} against ${base.fy}`,
        value: timesText(growth),
        note: firstYearMonths
          ? `Not from ${story.years.find(y => y.accounts).fy}, a short first year (${firstYearMonths.toFixed(1)} months)`
          : `${base.fy} is the first year with accounts in these records`,
      },
  ];
}

// Short facts under the summary: [{ label, value }]
export function companyFacts(story) {
  const s = story.summary;
  const names = s.directors.length > 6 ? [...s.directors.slice(0, 6), `${s.directors.length - 6} more`] : s.directors;
  return [
    { label: 'Directors, as per these records', value: names.length ? listText(names) : 'None in these records' },
    { label: 'Shareholders', value: s.shareholders ? `${s.shareholders.count.toLocaleString('en-IN')} (annual return for ${s.shareholders.fy})` : shareholdersUnknown(story) },
    { label: 'Latest filing in these records', value: s.lastFiled ? dateText(s.lastFiled) : '—' },
  ];
}

// No usable annual return: say whether one was in the file but left out
function shareholdersUnknown(story) {
  const rows = story.leftOut.filter(r => r.form === 'Annual return').map(r => r.row);
  if (!rows.length) return 'Not in these records';
  return `Not known: the annual ${rows.length === 1 ? 'return' : 'returns'} in the file (${rowsText(rows)}) could not be used`;
}

// "Incorporation filed on 11 Jul 2016. 18 filings in these records, 2016-17 to 2024-25."
export function metaLine(story) {
  const s = story.summary;
  const parts = [];
  if (s.incorporated) parts.push(`Incorporation filed on ${dateText(s.incorporated)}.`);
  if (story.years.length) {
    const range = story.years.length > 1 ? `, ${story.years[0].fy} to ${story.years[story.years.length - 1].fy}` : `, ${story.years[0].fy}`;
    parts.push(`${plural(story.filings.length, 'filing')} in these records${range}.`);
  }
  return parts.join(' ');
}

// ---------- Year by year ----------

// Small labels on a year card: [{ text, kind }], kind = fixed / flag / gap / plain
export function yearTags(year, story) {
  const tags = [];
  const a = year.accounts;
  const firstWithAccounts = story.years.find(y => y.accounts);
  if (!a) tags.push(year.unusable.length ? { text: 'Accounts not usable', kind: 'flag' } : { text: 'No accounts', kind: 'gap' });
  if (a && year === firstWithAccounts && story.summary.firstYearMonths) {
    tags.push({ text: `Short first year (${story.summary.firstYearMonths.toFixed(1)} months)`, kind: 'plain' });
  }
  if (a && year.profit < 0) tags.push({ text: 'Loss', kind: 'plain' });
  if (a && a.unitUsed) tags.push({ text: 'Unit corrected', kind: 'fixed' });
  if (a && a.replaces) tags.push({ text: a.revised ? 'Revised accounts used' : 'Filed twice', kind: a.revised ? 'fixed' : 'flag' });
  return tags;
}

// "Up 122.7% on 2017-18", or why there is no growth figure.
export function growthText(year, before) {
  if (year.revenue === null) return '';
  if (year.growth !== null) return `${year.growth >= 0 ? 'Up' : 'Down'} ${percent(Math.abs(year.growth))} on ${before.fy}`;
  if (!before) return 'First year in these records';
  if (before.revenue === null) return `Not compared: no ${before.unusable.length ? 'usable ' : ''}accounts for ${before.fy}`;
  if (before.revenue === 0) return `Not compared: no revenue in ${before.fy}`;
  return 'Not compared with the short first year';
}

// "8.5% of revenue"
export function marginText(year) {
  return year.margin === null ? '' : `${percent(year.margin)} of revenue`;
}

// One line in a year card's list of filings.
export function filingText(f, year) {
  switch (f.form) {
    case 'Accounts':
      if (year.accounts !== f) {
        const use = year.accounts;
        return `Accounts for ${f.fy}, not used: replaced by ${use.id}${use.id === f.id ? ` (row ${use.row})` : ''}`;
      }
      return `Accounts for ${f.fy}${f.revised ? ' (marked "Revised")' : ''}` +
        `${f.unitUsed ? `: unit corrected from ${f.asFiled.unit} to ${f.unitUsed}` : ''}` +
        `${f.copies > 1 ? ` (this row appears ${f.copies} times in the file)` : ''}`;
    case 'Annual return': return `Annual return for ${f.fy}: ${plural(f.shareholders, 'shareholder')}`;
    case 'Incorporation':
      return `Company incorporated${f.directors.length ? ` with directors ${listText(f.directors)}` : ''}` +
        `${f.capital !== null ? `; capital given as ${money(f.capital)}` : ''}`;
    case 'Share allotment': return `${f.shares.toLocaleString('en-IN')} new shares allotted for ${money(f.raised)}`;
    case 'Loan registered': return `Loan of ${money(f.amount)} registered with ${f.lender}`;
    case 'Loan repaid': return `Repayment recorded for a ${money(f.amount)} loan from ${f.lender}`;
    case 'Director joined': return `${f.name} joined as a director`;
    case 'Director left': return `${f.name} left as a director`;
    default: return `"${f.form}", a kind of filing this page doesn't know`;
  }
}

// ---------- Charts ----------

// What a chart shows when a year is tapped: { fy, value, note }. The value is exact, to the rupee.
export function barTip(year, before, key) {
  if (year[key] === null && year.unusable.length) {
    return { fy: year.fy, value: 'Not usable', note: `The accounts in the file (${rowsText(year.unusable)}) could not be used, so this year is left empty` };
  }
  if (year[key] === null) return { fy: year.fy, value: 'No accounts', note: 'Not in these records, so this year is left empty' };
  const v = year[key];
  let note = money(v);
  if (key === 'revenue') {
    const g = growthText(year, before);
    if (g) note += `, ${g[0].toLowerCase()}${g.slice(1)}`;
  } else if (year.margin !== null) {
    note += `, ${marginText(year)}${v < 0 ? ' (a loss)' : ''}`;
  }
  const a = year.accounts;
  if (a.unitUsed) note += `. Corrected: filed as ${asFiledText(a.raw[key], a.asFiled.unit)}`;
  return { fy: year.fy, value: exact(v), note };
}

// ---------- What we found ----------

// The heading over a group of the same problem: ("Row left out", 9) → "Rows left out: 9"
const PLURAL_TITLES = {
  'Row left out': 'Rows left out',
  'Duplicate row removed': 'Duplicate rows removed',
  'Date written in a different style': 'Dates written in a different style',
  'Date could be read two ways': 'Dates that could be read two ways',
  'No accounts for a year': 'Years with no accounts',
  'Accounts filed twice for one year': 'Years with accounts filed twice',
  'Money unit looks wrong (lakhs vs crores)': 'Money units that look wrong (lakhs vs crores)',
  'Two different filings share one reference number': 'Reference numbers shared by different filings',
  'Repayment of a loan not in these records': 'Repayments of loans not in these records',
  'Repayment dated before the loan was registered': 'Repayments dated before their loan was registered',
  'Long period with no filings': 'Long periods with no filings',
  'Unknown kind of filing': 'Unknown kinds of filing',
};
export function runTitle(title, count) {
  return `${count === 1 ? title : PLURAL_TITLES[title] || title}: ${count.toLocaleString('en-IN')}`;
}

// { fixed: 6, flag: 1, gap: 3, check: 2 }
export function countByType(problems) {
  const counts = Object.fromEntries(Object.keys(TYPES).map(t => [t, 0]));
  for (const p of problems) counts[p.type]++;
  return counts;
}
