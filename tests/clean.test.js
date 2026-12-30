// Tests for clean.js. Run with:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildStory } from '../js/clean.js';
import { readDate, readFY, fyOfDate, daysBetween } from '../js/dates.js';
import { money, timesText } from '../js/format.js';

const json = readFileSync(new URL('../filings.json', import.meta.url), 'utf8');
const story = buildStory(json);
const year = fy => story.years.find(y => y.fy === fy);
const titles = s => s.problems.map(p => `${p.type}: ${p.title}`);
const has = (s, title) => s.problems.find(p => p.title === title);

// Small made-up files for edge cases
const file = rows => JSON.stringify({ company: 'Test Co', filings: rows });
const accounts = (fy, revenue, profit, unit = 'lakhs') => ({
  id: `A${fy}`, form: 'Accounts', filed: `${Number(fy.slice(0, 4)) + 1}-10-30`,
  financial_year: fy, unit, revenue, profit,
});

test('19 rows become 18 filings (one duplicate removed)', () => {
  assert.equal(story.rowsInFile, 19);
  assert.equal(story.filings.length, 18);
  assert.equal(story.filings.filter(f => f.id === 'S1081').length, 1);
});

test('every year in rupees matches the JSON (typed by hand)', () => {
  const expected = {
    '2016-17': [1840000, -310000],     // rupees
    '2017-18': [9640000, 410000],      // 96.4 / 4.1 lakhs
    '2018-19': [21470000, 1820000],    // 214.7 / 18.2 lakhs
    '2019-20': [19830000, -2260000],   // 198.3 / -22.6 lakhs
    '2020-21': [null, null],           // no accounts
    '2021-22': [41290000, 2980000],    // revised: 412.9 / 29.8 lakhs
    '2022-23': [63800000, 5400000],    // 6.38 / 0.54 crores
    '2023-24': [89100000, 7700000],    // 8.91 / 0.77 read as crores
    '2024-25': [112460000, 10230000],  // 1124.6 / 102.3 lakhs
  };
  assert.deepEqual(story.years.map(y => y.fy), Object.keys(expected));
  for (const [fy, [revenue, profit]] of Object.entries(expected)) {
    assert.equal(year(fy).revenue, revenue, `${fy} revenue`);
    assert.equal(year(fy).profit, profit, `${fy} profit`);
  }
});

test('only 2023-24 gets a unit correction, and the filed figures are kept', () => {
  const corrected = story.years.filter(y => y.accounts && y.accounts.unitUsed);
  assert.deepEqual(corrected.map(y => y.fy), ['2023-24']);
  const a = year('2023-24').accounts;
  assert.deepEqual(a.asFiled, { unit: 'lakhs', revenue: 891000, profit: 77000 });
  assert.equal(a.raw.revenue, 8.91);
  assert.equal(a.raw.unit, 'lakhs');
  const fix = has(story, 'Money unit looks wrong (lakhs vs crores)');
  assert.match(fix.detail, /8\.6% of revenue/);          // margin reason
  assert.match(fix.detail, /never have 2 decimal places/);   // decimal reason
});

test('2021-22 uses the revised accounts and keeps the original', () => {
  const a = year('2021-22').accounts;
  assert.equal(a.id, 'S1171');
  assert.equal(a.replaces.id, 'S1166');
  assert.match(has(story, 'Accounts filed twice for one year').detail, /revenue \+₹10 lakh, profit −₹1\.7 lakh/);
});

test('2020-21 is a gap: no figures, and no growth worked out across it', () => {
  assert.equal(year('2020-21').accounts, null);
  assert.equal(year('2021-22').growth, null);
  assert.ok(story.problems.some(p => p.title === 'No accounts for a year' && p.fy === '2020-21'));
});

test('growth is measured from 2017-18, the first full year: "11.7 times"', () => {
  const s = story.summary;
  assert.equal(s.base.fy, '2017-18');
  assert.equal(s.latest.fy, '2024-25');
  assert.equal(Number(s.growth.toFixed(1)), 11.7);
  assert.equal(timesText(s.growth), '11.7 times');
  assert.equal(Number(s.firstYearMonths.toFixed(1)), 8.7);
  assert.equal(year('2017-18').growth, null);   // not measured from the 9-month first year
});

test('the loan repayment is flagged (204 days early) and its date is kept as filed', () => {
  const p = has(story, 'Repayment dated before the loan was registered');
  assert.deepEqual(p.ids, ['S1102', 'S1190']);
  assert.match(p.detail, /204 days before/);
  const repaid = story.filings.find(f => f.id === 'S1190');
  assert.equal(repaid.filed, '2019-06-30');
  assert.equal(repaid.loanId, 'S1102');
});

test('annual returns are missing for 6 of 9 years (2024-25 may just be after the file ends)', () => {
  const detail = has(story, 'Annual returns missing for some years').detail;
  assert.match(detail, /only 3 of 9 years.*2018-19, 2019-20, 2020-21, 2021-22, 2023-24, 2024-25/);
  assert.match(detail, /file ends on 30 Oct 2025, so the 2024-25 return may simply have been filed later/);
});

test('the share allotment raises a gentle authorised-capital point to check', () => {
  const p = has(story, 'Point to check: authorised capital');
  assert.equal(p.type, 'check');
  assert.deepEqual(p.ids, ['S1001', 'S1077']);
});

test('renaming every id gives the same problems (nothing is tied to these ids)', () => {
  const renamed = JSON.parse(json);
  for (const f of renamed.filings) f.id = `X${f.id.slice(1)}`;   // S1081 → X1081
  const other = buildStory(JSON.stringify(renamed));
  assert.deepEqual(titles(other), titles(story));
  assert.equal(other.years.find(y => y.fy === '2023-24').revenue, 89100000);
});

test('dates: day first, ambiguous ones flagged, impossible ones rejected, April starts a new year', () => {
  assert.equal(readDate('2019-10-29').iso, '2019-10-29');
  assert.equal(readDate('29/10/2019').iso, '2019-10-29');
  assert.equal(readDate('29/10/2019').style, 'day-first');
  assert.equal(readDate('05/10/2019').style, 'ambiguous');
  assert.equal(readDate('05/10/2019').iso, '2019-10-05');
  assert.equal(readDate('31/02/2020').iso, null);
  assert.equal(readDate('soon').iso, null);
  assert.equal(fyOfDate('2019-03-31'), '2018-19');
  assert.equal(fyOfDate('2019-04-01'), '2019-20');
  assert.equal(daysBetween('2019-06-30', '2020-01-20'), 204);
});

test('unit rule: fixes a middle year only when revenue AND profit both fit', () => {
  // Both revenue and profit about 100× too small → corrected
  const both = buildStory(file([accounts('2020-21', 100, 10), accounts('2021-22', 1.2, 0.12), accounts('2022-23', 140, 14)]));
  assert.equal(both.years[1].revenue, 12000000);
  // Only revenue about 100× off, profit normal → flagged, shown as filed
  const revenueOnly = buildStory(file([accounts('2020-21', 100, 10), accounts('2021-22', 1.2, 12), accounts('2022-23', 140, 14)]));
  assert.equal(revenueOnly.years[1].revenue, 120000);
  assert.ok(has(revenueOnly, 'Figures look far off from the years around them'));
  // Last year far off → only flagged (one neighbour can't tell us which is wrong)
  const last = buildStory(file([accounts('2020-21', 100, 10), accounts('2021-22', 120, 12), accounts('2022-23', 1.4, 0.14)]));
  assert.equal(last.years[2].revenue, 140000);
  assert.ok(has(last, 'Figures look far off from the year next to them'));
});

// A real bad year (revenue ₹10 crore → ₹14 lakh → ₹11 crore) can look like lakhs typed instead of crores.
// The margin (profit ÷ revenue) is the same in any unit, so it must match both neighbours before we correct anything.
const badYear = (profit, before = 100, after = 110) =>
  buildStory(file([accounts('2020-21', 1000, before), accounts('2021-22', 14, profit), accounts('2022-23', 1100, after)]));
const yearIn = (s, fy) => s.years.find(y => y.fy === fy);
const FAR = 'Figures look far off from the years around them';

test('unit rule: a bad year with a small loss or an unusual margin is only flagged, not "fixed"', () => {
  for (const profit of [-0.5, 0.5, 4]) {   // −3.6%, 3.6% and 28.6% of revenue, against 10% in the years around it
    const s = badYear(profit);
    assert.equal(yearIn(s, '2021-22').revenue, 1400000, `profit ${profit}: shown as filed (₹14 lakh)`);
    assert.match(has(s, FAR).detail, /in those years, so it may be a real change/, `profit ${profit}: flagged for its margin`);
  }
  assert.match(has(badYear(-0.5), FAR).detail, /profit is −3\.6% of revenue, against 10\.0% and 10\.0% in those years/);
  // The same bad year with the neighbours' margin (10%) looks exactly like a unit slip, so it is corrected
  assert.equal(yearIn(badYear(1.4), '2021-22').revenue, 140000000);
});

test('unit rule: next to a loss year, the margin must still match BOTH neighbours', () => {
  // −10% before, +10% after: a −3.6% year matches neither, so it is only flagged
  const between = badYear(-0.5, -100, 110);
  assert.equal(yearIn(between, '2021-22').revenue, 1400000);
  assert.ok(has(between, FAR));
  // Losses of 10% on both sides and in this year too: a unit slip in a loss-making company is corrected
  const losses = badYear(-1.4, -100, -110);
  assert.equal(yearIn(losses, '2021-22').revenue, 140000000);
  assert.equal(yearIn(losses, '2021-22').profit, -14000000);
});

test('unit rule: a missing year next to it is skipped, and the nearest year with accounts is used', () => {
  // No accounts for 2020-21, so 2021-22 is compared with 2019-20 and 2022-23
  const s = buildStory(file([accounts('2019-20', 1000, 100), accounts('2021-22', 14, 1.4), accounts('2022-23', 1100, 110)]));
  assert.equal(yearIn(s, '2021-22').revenue, 140000000);
  assert.match(has(s, 'Money unit looks wrong (lakhs vs crores)').detail, /smaller than 2019-20/);
  assert.ok(!yearIn(s, '2020-21').accounts, 'the missing year stays empty');
});

test('unit rule: a year is never corrected by comparing it with a year that was just flagged', () => {
  // If 2021-22 had the same slip (S1171 ÷100), it can only be flagged: its nearest earlier accounts are 2019-20, a loss year.
  // 2022-23 then sits between two tiny years, but it must keep its ₹6.38 crore, and S1239 must still be corrected.
  const data = JSON.parse(json);
  const s1171 = data.filings.find(f => f.id === 'S1171');
  s1171.revenue /= 100;
  s1171.profit /= 100;
  const s = buildStory(JSON.stringify(data));
  assert.deepEqual(s.problems.filter(p => p.title === FAR).map(p => p.fy).sort(), ['2021-22', '2022-23']);
  assert.equal(yearIn(s, '2022-23').revenue, 63800000, '2022-23 keeps ₹6.38 crore');
  assert.match(s.problems.find(p => p.title === FAR && p.fy === '2022-23').detail, /2021-22 is flagged itself/);
  assert.equal(yearIn(s, '2023-24').revenue, 89100000, 'S1239 is still corrected');
});

test('bad input never throws and always gives a friendly message', () => {
  for (const bad of ['', '   ', 'not json', '{}', 'null', '42', '[]', '{"filings": []}', 'x'.repeat(2_000_001)]) {
    const result = buildStory(bad);
    assert.equal(typeof result.error, 'string', `no message for ${bad.slice(0, 20)}`);
  }
  // Broken rows are left out with a reason; good rows still work
  const mixed = buildStory(file([
    null,
    { id: 'B1', form: 'Accounts', filed: '2020-10-30', financial_year: '2019-20', unit: 'thousands', revenue: 5, profit: 1 },
    { id: 'B2', form: 'Accounts', filed: '2020-10-30', financial_year: '2019-20', unit: 'lakhs', revenue: '214.7', profit: 1 },
    { id: 'B3', form: 'Accounts', filed: '2020-10-30', unit: 'lakhs', revenue: 5, profit: 1 },
    { id: 'B4', form: 'Director joined', filed: '2020-05-01', name: 'A Person' },
  ]));
  assert.equal(mixed.filings.length, 1);
  assert.equal(mixed.problems.filter(p => p.title === 'Row left out').length, 4);
  // A plain list of filings (no company wrapper) is accepted
  const list = buildStory(JSON.stringify([{ id: 'C1', form: 'Director joined', filed: '2021-01-01', name: 'B' }]));
  assert.equal(list.company, 'Unnamed company');
});

test('a mistyped financial year is left out instead of breaking the years', () => {
  const s = buildStory(file([
    accounts('2018-19', 100, 10),
    { ...accounts('2019-20', 110, 11), id: 'BAD1', financial_year: '0019-20' },   // not a real year
    { ...accounts('2020-21', 120, 12), id: 'BAD2', financial_year: '2025-26' },   // filed 2021, before that year ended
    accounts('2021-22', 130, 13),
  ]));
  assert.deepEqual(s.years.map(y => y.fy), ['2018-19', '2019-20', '2020-21', '2021-22']);
  assert.equal(s.leftOut.length, 2);
  assert.match(s.leftOut[0].reason, /does not give a valid financial year/);
  assert.match(s.leftOut[1].reason, /before the 2025-26 year it covers had ended/);
  assert.equal(readFY('2119-20'), null);
  assert.equal(readFY('2019-21'), null);
  assert.equal(readFY('2019-20'), '2019-20');
});

test('a year whose accounts were left out says so, instead of "no accounts"', () => {
  const s = buildStory(file([
    accounts('2018-19', 100, 10),
    accounts('2019-20', 110, 11, 'thousands'),   // unknown unit → left out
    accounts('2020-21', 120, 12),
  ]));
  const gap = s.problems.find(p => p.title === 'No accounts for a year');
  assert.match(gap.detail, /The 2019-20 accounts could not be used \(row 2 was left out: its money unit is unknown/);
});

test('two accounts with the same id and date are told apart by row, and the later row is used', () => {
  const s = buildStory(file([accounts('2020-21', 100, 10), accounts('2020-21', 104.5, 10)]));
  const p = has(s, 'Accounts filed twice for one year');
  assert.equal(p.type, 'flag');
  assert.deepEqual(p.ids, ['A2020-21']);
  assert.match(p.detail, /Using A2020-21, row 2 \(30 Oct 2021\) because it comes later in the file/);
  assert.match(p.detail, /revenue \+₹4\.5 lakh, profit no change/);
  assert.equal(s.years[0].revenue, 10450000);
});

test('an unknown kind of filing is kept and pointed out', () => {
  const s = buildStory(file([{ id: 'U1', form: 'Charge modified', filed: '2021-05-01' }]));
  assert.equal(s.filings.length, 1);
  assert.equal(has(s, 'Unknown kind of filing').type, 'check');
});

test('money and growth read the Indian way', () => {
  assert.equal(money(77000), '₹77,000');
  assert.equal(money(1840000), '₹18.4 lakh');
  assert.equal(money(112460000), '₹11.25 crore');
  assert.equal(money(-310000), '−₹3.1 lakh');
  assert.equal(money(null), '—');
  assert.equal(timesText(12.3), '12.3 times');
  assert.equal(timesText(12), '12 times');
  assert.equal(timesText(1.4), 'Up 40.0%');
  assert.equal(timesText(0.3), 'Down 70.0%');
});
