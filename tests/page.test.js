// Tests for what the page shows: the sentences (words.js), number formats, the chart scale,
// the sample files, and the promise that no row disappears silently. Run with:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildStory, MAX_CHARS } from '../js/clean.js';
import { SAMPLES } from '../js/samples.js';
import { niceTicks } from '../js/chart.js';
import { exact, tickText, asFiledText, percent, money } from '../js/format.js';
import * as words from '../js/words.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const real = buildStory(read('../filings.json'));
const sample = label => SAMPLES.find(s => s.label === label);
const broken = buildStory(sample('Broken').text());
const long = buildStory(sample('Very long').text());

// Small made-up files for edge cases
const file = rows => JSON.stringify({ company: 'Test Co', filings: rows });
const accounts = (fy, revenue, profit, extra = {}) => ({
  id: `A${fy}`, form: 'Accounts', filed: `${Number(fy.slice(0, 4)) + 1}-10-30`, financial_year: fy, unit: 'lakhs', revenue, profit, ...extra,
});
const joined = (id, filed) => ({ id, form: 'Director joined', filed, name: 'A Person' });

test('every row is accounted for: rows in the file = shown + duplicates counted once + left out', () => {
  for (const [name, s] of [['real', real], ['Broken', broken], ['Very long', long]]) {
    assert.equal(s.rowsInFile, s.filings.length + s.merged + s.leftOut.length, name);
  }
  assert.deepEqual([real.rowsInFile, real.filings.length, real.merged, real.leftOut.length], [19, 18, 1, 0]);
});

test('every left-out row is listed with its reason and the row as written', () => {
  assert.equal(broken.leftOut.length, 9);
  for (const r of broken.leftOut) {
    const p = broken.problems.find(q => q.title === 'Row left out' && q.detail.startsWith(`Row ${r.row} `));
    assert.ok(p, `row ${r.row} has no problem entry`);
    assert.ok(p.detail.includes(r.reason));
    assert.equal(p.filed, r.asWritten);
  }
  assert.match(broken.leftOut.find(r => r.id === 'B06').reason, /before the 2023-24 year it covers had ended/);
});

test('accounts that are in the file but left out are never called missing', () => {
  // Broken: rows 3, 4 and 5 are the 2019-20, 2020-21 and 2021-22 accounts, each left out for a different reason
  const gaps = broken.problems.filter(p => p.title === 'No accounts for a year');
  assert.deepEqual(gaps.map(p => p.fy), ['2019-20', '2020-21', '2021-22']);
  for (const p of gaps) assert.match(p.detail, /could not be used \(row [345] was left out/);
  assert.equal(broken.leftOut.find(r => r.id === 'B03').fy, '2019-20');   // a bad date still keeps its year

  const more = words.summaryText(broken).more.join(' ');
  assert.ok(more.includes('The accounts for 2019-20, 2020-21 and 2021-22 are in the file but could not be used, so those years are left empty.'));
  assert.ok(!more.includes('There are no accounts'));

  const year = fy => broken.years.find(y => y.fy === fy);
  assert.deepEqual(year('2020-21').unusable, [4]);
  assert.deepEqual(words.yearTags(year('2020-21'), broken), [{ text: 'Accounts not usable', kind: 'flag' }]);
  assert.deepEqual(words.barTip(year('2019-20'), year('2018-19'), 'revenue'), {
    fy: '2019-20', value: 'Not usable', note: 'The accounts in the file (row 3) could not be used, so this year is left empty',
  });
  assert.equal(words.growthText(year('2022-23'), year('2021-22')), 'Not compared: no usable accounts for 2021-22');

  // The same for annual returns: row 16 is the 2022-23 return (row 7's year is not a real year)
  assert.match(broken.problems.find(p => p.title === 'Annual returns missing for some years').detail, /In the file, but could not be used: 2022-23/);
  assert.equal(words.companyFacts(broken)[1].value, 'Not known: the annual returns in the file (rows 7 and 16) could not be used');

  // The demo file's 2020-21 really is missing, and says so
  assert.ok(words.summaryText(real).more.includes('There are no accounts for 2020-21 in these records.'));
});

test('left-out rows read well on a phone: one field per line, headings in the plural', () => {
  const b04 = broken.leftOut.find(r => r.id === 'B04').asWritten.split('\n');
  assert.ok(b04.includes('unit: "thousands"') && b04.includes('revenue: 6100'), b04.join(' / '));
  assert.ok(broken.leftOut.find(r => r.id === 'B05').asWritten.split('\n').includes('revenue: "71.2"'));   // text keeps its quotes
  assert.equal(broken.leftOut.find(r => r.row === 10).asWritten, 'null');
  assert.equal(words.runTitle('Row left out', 9), 'Rows left out: 9');
  assert.equal(words.runTitle('Row left out', 1), 'Row left out: 1');
  assert.equal(words.runTitle('Date written in a different style', 127), 'Dates written in a different style: 127');
});

test('a file where every row is bad shows no years, but keeps every reason', () => {
  const s = buildStory(file([null, { id: 'X1' }, { id: 'X2', form: 'Accounts', filed: 'soon' }, 'text']));
  assert.equal(s.error, undefined);
  assert.deepEqual(s.years, []);
  assert.equal(s.leftOut.length, 4);
  assert.equal(s.problems.filter(p => p.title === 'Row left out').length, 4);
  assert.equal(s.summary.latest, null);
  assert.match(words.summaryText(s).lead, /no usable accounts/);
});

test('every kind of problem in the code shows "as filed" and "we show"', () => {
  // Read the problem titles straight from the code, so a new kind of problem can't skip this test
  const source = read('../js/clean.js') + read('../js/checks.js');
  const allTitles = [...source.matchAll(/problem\([^,]+,\s*'([^']+)'/g)].map(m => m[1]);
  assert.ok(allTitles.length >= 20);

  const fixtures = [
    real, broken, long,
    buildStory(JSON.stringify([joined('C1', '2021-01-01')])),                                          // no company name
    buildStory(file([accounts('2020-21', 100, 10), accounts('2021-22', 1.2, 12), accounts('2022-23', 140, 14)])),   // far off, middle
    buildStory(file([accounts('2020-21', 100, 10), accounts('2021-22', 120, 12), accounts('2022-23', 1.4, 0.14)])), // far off, last
    buildStory(file([joined('Q1', '2018-01-10'), joined('Q2', '2020-06-10')])),                         // 29 quiet months
    buildStory(file([accounts('2020-21', 100, 10), { ...accounts('2020-21', 104, 11), id: 'A2', filed: '2021-12-01' }])),   // twice, not revised
  ];
  const seen = new Set();
  for (const s of fixtures) {
    for (const p of s.problems) {
      seen.add(p.title);
      assert.ok(words.TYPES[p.type], `${p.title}: unknown type ${p.type}`);
      assert.ok(typeof p.filed === 'string' && p.filed.trim(), `${p.title}: no "as filed"`);
      assert.ok(typeof p.shown === 'string' && p.shown.trim(), `${p.title}: no "we show"`);
      assert.ok(p.detail.trim(), `${p.title}: no detail`);
    }
  }
  for (const title of allTitles) assert.ok(seen.has(title), `no test file triggers "${title}"`);
});

test('every filing lands on a year card', () => {
  for (const s of [real, broken, long]) {
    const fys = new Set(s.years.map(y => y.fy));
    assert.ok(s.filings.every(f => fys.has(f.fy)));
  }
});

test('the samples do what their buttons say', () => {
  assert.equal(buildStory(sample('Empty').text()).error, 'The file is empty.');
  assert.doesNotThrow(() => JSON.parse(sample('Broken').text()));   // broken rows, but readable JSON
  const text = sample('Very long').text();
  assert.ok(text.length < MAX_CHARS && text.length > 100_000);
  assert.ok(long.rowsInFile > 900 && long.problems.length > 200);
  assert.ok(long.company.length > 60);
});

test('the top of the page says "11.7 times" once, measured from 2017-18, never 61×', () => {
  const { lead, more } = words.summaryText(real);
  assert.equal(lead, 'Revenue grew from ₹96.4 lakh in 2017-18, its first full year, to ₹11.25 crore in 2024-25.');
  const top = [lead, ...more, ...words.keyFigures(real).flatMap(f => [f.label, f.value, f.note])].join(' | ');
  assert.equal(top.split('11.7').length - 1, 1, top);
  assert.ok(!/61|nearly|\(/.test(lead + words.keyFigures(real)[2].value));
  assert.ok(more.includes('There are no accounts for 2020-21 in these records.'));
  assert.ok(more.some(m => m.includes('2016-17 (a short first year of 8.7 months) and 2019-20')));
  assert.equal(words.eventsSentence(real),
    'These records also show a share allotment that raised ₹45 lakh, a ₹1.2 crore loan registered with Sample Bank and a change of director (one left, one joined).');
  assert.deepEqual(words.keyFigures(real).map(f => f.value), ['₹11.25 crore', '₹1.02 crore', '11.7 times']);
  assert.equal(words.keyFigures(real)[2].note, 'Not from 2016-17, a short first year (8.7 months)');
  assert.equal(words.keyFigures(real)[0].note, '₹1,124.6 lakh as filed');
  assert.equal(words.metaLine(real), 'Incorporation filed on 11 Jul 2016. 18 filings in these records, 2016-17 to 2024-25.');
});

test('sentences still read well with little or odd data', () => {
  const none = buildStory(file([joined('D1', '2021-01-01')]));
  assert.match(words.summaryText(none).lead, /no usable accounts/);
  assert.deepEqual(words.keyFigures(none).map(f => f.value), ['—', '—', '—']);
  assert.equal(words.eventsSentence(none), 'These records also show a director joining.');

  const one = buildStory(file([accounts('2021-22', 50, 5)]));
  assert.equal(words.summaryText(one).lead, 'Revenue was ₹50 lakh in 2021-22, the latest year with accounts in these records.');
  assert.equal(words.keyFigures(one)[2].value, '—');

  const fell = buildStory(file([accounts('2020-21', 100, 10), accounts('2021-22', 80, -5)]));
  assert.equal(words.summaryText(fell).lead, 'Revenue fell from ₹1 crore in 2020-21 to ₹80 lakh in 2021-22.');
  assert.equal(words.keyFigures(fell)[1].label, 'Loss, 2021-22');
});

test('tapping a bar shows the exact figure, and says when it was corrected', () => {
  const at = fy => real.years.findIndex(y => y.fy === fy);
  const tip = (fy, key) => words.barTip(real.years[at(fy)], real.years[at(fy) - 1], key);
  assert.deepEqual(tip('2023-24', 'revenue'), {
    fy: '2023-24', value: '₹8,91,00,000', note: '₹8.91 crore, up 39.7% on 2022-23. Corrected: filed as ₹8.91 lakh',
  });
  assert.equal(tip('2019-20', 'profit').value, '−₹22,60,000');
  assert.equal(tip('2020-21', 'revenue').value, 'No accounts');
  assert.match(tip('2021-22', 'revenue').note, /not compared: no accounts for 2020-21/);
});

test('numbers read the Indian way, with a real minus sign', () => {
  assert.equal(exact(21470000), '₹2,14,70,000');
  assert.equal(exact(-2260000), '−₹22,60,000');
  assert.equal(exact(null), '—');
  assert.equal(tickText(0), '₹0');
  assert.equal(tickText(20000000), '₹2 Cr');
  assert.equal(tickText(12500000), '₹1.25 Cr');
  assert.equal(tickText(-2500000), '−₹25 L');
  assert.equal(tickText(50000), '₹50,000');
  assert.equal(asFiledText(1124.6, 'lakhs'), '₹1,124.6 lakh');
  assert.equal(asFiledText(6.38, 'crores'), '₹6.38 crore');
  assert.equal(asFiledText(-310000, 'rupees'), '−₹3,10,000');
  assert.equal(percent(-0.114), '−11.4%');
  assert.equal(money(5e12), '₹5,00,000 crore');
});

test('the chart scale uses round steps and always includes zero', () => {
  assert.deepEqual(niceTicks(0, 112460000), [0, 2e7, 4e7, 6e7, 8e7, 1e8, 1.2e8]);
  assert.deepEqual(niceTicks(-2260000, 10230000), [-2.5e6, 0, 2.5e6, 5e6, 7.5e6, 1e7, 1.25e7]);
  assert.deepEqual(niceTicks(-500000, -100000).slice(-1), [-100000]);
  for (const [low, high] of [[0, 1], [-7, 3], [0, 999999999], [-123456, 0], [0, 0]]) {
    const ticks = niceTicks(Math.min(low, 0), Math.max(high, 0));
    assert.ok(ticks.length >= 2 && ticks.length <= 7, `${low}..${high}: ${ticks}`);
    assert.ok(ticks[0] <= Math.min(low, 0) && ticks[ticks.length - 1] >= Math.max(high, 0));
  }
});
