// Print the cleaned data as Markdown, to compare with filings.json by eye.
// Run:  npm run report
import { readFileSync } from 'node:fs';
import { buildStory } from '../js/clean.js';
import { money, inLakh, percent, timesText, dateText } from '../js/format.js';

const story = buildStory(readFileSync(new URL('../filings.json', import.meta.url), 'utf8'));
if (story.error) {
  console.log('Error:', story.error);
  process.exit(1);
}

const row = cells => console.log(`| ${cells.join(' | ')} |`);
const lakh = rupees => (rupees === null ? '—' : inLakh(rupees).toLocaleString('en-IN'));
const s = story.summary;

console.log(`## ${story.company}\n`);
console.log(`${story.rowsInFile} rows in the file → ${story.filings.length} filings used. ` +
  `${s.yearsWithAccounts} of ${s.yearsCovered} financial years have accounts.\n`);

console.log('### Years (₹ lakh)\n');
row(['Year', 'ID', 'As filed (revenue / profit, unit)', 'Revenue', 'Profit', 'Margin', 'Revenue growth', 'What we did']);
row(Array(8).fill('---'));
for (const y of story.years) {
  const a = y.accounts;
  if (!a) {
    row([y.fy, '—', '—', '—', '—', '—', '—', 'no accounts in the file: left empty']);
    continue;
  }
  const did = [];
  if (a.unitUsed) did.push(`unit corrected: ${a.unit} → ${a.unitUsed}`);
  else if (a.unit !== 'lakhs') did.push(`converted from ${a.unit}`);
  if (a.replaces) did.push(`revised version used (replaces ${a.replaces.id}: ${a.replaces.raw.revenue} / ${a.replaces.raw.profit})`);
  if (a.copies > 1) did.push(`duplicate removed (appeared ${a.copies} times)`);
  const growth = y.growth === null ? '—' : `${y.growth >= 0 ? '+' : '−'}${Math.abs(y.growth * 100).toFixed(1)}%`;
  row([y.fy, a.id, `${a.raw.revenue} / ${a.raw.profit} ${a.raw.unit}`, lakh(y.revenue), lakh(y.profit),
    y.margin === null ? '—' : percent(y.margin), growth, did.join('; ') || 'used as filed']);
}

console.log('\n### Other filings\n');
row(['Date as filed', 'Read as', 'Year', 'ID', 'Filing', 'Details']);
row(Array(6).fill('---'));
for (const f of story.filings.filter(f => f.form !== 'Accounts')) {
  const yearSource = f.form === 'Annual return' ? 'given' : 'from date';
  row([f.filedAsWritten, dateText(f.filed), `${f.fy} (${yearSource})`, f.id, f.form, details(f)]);
}

console.log('\n### Problems found\n');
story.problems.forEach((p, i) => {
  console.log(`${i + 1}. **[${p.type}] ${p.title}**${p.ids.length ? ` (${p.ids.join(', ')})` : ''}: ${p.detail}`);
});

console.log('\n### Headline\n');
console.log(`- Latest year with accounts: ${s.latest.fy}: revenue ${money(s.latest.revenue)}, profit ${money(s.latest.profit)}`);
console.log(`- Growth from ${s.base.fy} (first full year) to ${s.latest.fy}: ${timesText(s.growth)}`);
console.log(`- Loss years (of the years with accounts): ${s.lossYears.join(', ')}`);
console.log(`- Directors as per these records: ${s.directors.join(', ')}`);
console.log(`- Shareholders (latest annual return, ${s.shareholders.fy}): ${s.shareholders.count}`);
console.log(`- Latest filing in these records: ${dateText(s.lastFiled)}`);

function details(f) {
  if (f.form === 'Incorporation') return `directors ${f.directors.join(', ')}; capital ${money(f.capital)}`;
  if (f.form === 'Annual return') return `${f.shareholders} shareholders`;
  if (f.form === 'Share allotment') return `${f.shares.toLocaleString('en-IN')} shares for ${money(f.raised)}`;
  if (f.form.startsWith('Loan')) return `${money(f.amount)}, ${f.lender}${f.loanId ? ` (matched to ${f.loanId})` : ''}`;
  if (f.form.startsWith('Director')) return f.name;
  return '';
}
