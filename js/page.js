// page.js: draws a story (from clean.js) into the sections of index.html.
// Each section has one function. Text from the file always goes in through el(), as plain text.

import { el, fill, icon, longList } from './dom.js';
import { barChart } from './chart.js';
import { money, percent, dateText, filedFigures } from './format.js';
import * as words from './words.js';

export function renderStory(story) {
  document.title = `${story.company.slice(0, 70)}: company story`;
  renderSummary(story);
  renderCharts(story);
  renderYears(story);
  renderFindings(story);
}

// ---------- 1. Summary: the one-minute story ----------

function renderSummary(story) {
  const text = words.summaryText(story);
  const madeUp = /made[\s-]?up|fictional|invented/i.test(story.note);
  const name = el('h1', { class: story.company.length > 90 ? 'company clamp' : 'company' }, story.company);
  const showName = story.company.length > 90
    ? el('button', { type: 'button', class: 'text-button' }, 'Show the full name') : null;
  showName?.addEventListener('click', () => { name.classList.remove('clamp'); showName.remove(); });

  fill(document.getElementById('summary'),
    el('div', { class: 'notice-row' },
      madeUp ? el('span', { class: 'pill pill-notice' }, icon('info'), 'Made-up company') : null,
      story.note ? el('span', { class: 'note' }, story.note) : null),
    name,
    showName,
    el('p', { class: 'meta' }, words.metaLine(story)),
    el('p', { class: 'lead' }, text.lead),
    el('dl', { class: 'figures' }, ...words.keyFigures(story).map(f =>
      el('div', { class: 'figure' },
        el('dt', {}, f.label),
        el('dd', { class: 'figure-value' }, f.value),
        el('dd', { class: 'figure-note' }, f.note)))),
    text.more.length ? el('p', { class: 'story' }, text.more.join(' ')) : null,
    el('dl', { class: 'facts' }, ...words.companyFacts(story).map(f =>
      el('div', {}, el('dt', {}, f.label), el('dd', {}, f.value)))),
    foundTeaser(story),
  );
}

// "We found 12 things in this data" with a count for each kind
function foundTeaser(story) {
  const counts = words.countByType(story.problems);
  const total = story.problems.length;
  return el('div', { class: 'teaser' },
    el('p', { class: 'teaser-text' }, total
      ? `We found ${words.plural(total, 'thing')} worth knowing in this data, and say what we did about each.`
      : 'We found nothing unusual in this data.'),
    el('ul', { class: 'type-counts' }, ...Object.entries(words.TYPES).filter(([type]) => counts[type]).map(([type, info]) =>
      el('li', {}, el('a', { href: `#found-${type}` }, icon(type), `${counts[type].toLocaleString('en-IN')} ${info.label.toLowerCase()}`)))),
    total ? el('a', { href: '#found', class: 'teaser-link' }, 'See what we found') : null);
}

// ---------- 2. Charts ----------

function renderCharts(story) {
  const { years } = story;
  const latest = years.indexOf(story.summary.latest);
  const hasGap = years.some(y => !y.accounts);
  const hasUnusable = years.some(y => !y.accounts && y.unusable.length);
  const hasFix = years.some(y => y.accounts?.unitUsed);

  for (const key of ['revenue', 'profit']) {
    const box = document.getElementById(`chart-${key}`);
    const readout = document.getElementById(`readout-${key}`);
    const legend = document.getElementById(`key-${key}`);
    if (latest < 0) {
      box.watcher?.disconnect();
      box.replaceChildren(el('p', { class: 'empty' }, 'No usable accounts in this file, so there is nothing to chart.'));
      readout.replaceChildren();
      legend.replaceChildren();
      continue;
    }
    const bars = years.map((y, i) => ({
      label: y.fy,
      value: y[key],
      tag: y.accounts?.unitUsed ? 'Corrected' : '',
      gap: y.unusable.length ? 'Not usable' : 'No accounts',   // the label inside an empty year
      tip: words.barTip(y, years[i - 1], key),
    }));
    barChart(box, readout, bars, { name: key === 'revenue' ? 'Revenue' : 'Profit', selected: latest });
    fill(legend,
      key === 'profit' ? el('li', {}, el('span', { class: 'swatch' }), 'Profit') : null,
      key === 'profit' && years.some(y => y.profit < 0) ? el('li', {}, el('span', { class: 'swatch swatch-loss' }), 'Loss') : null,
      hasGap ? el('li', {}, el('span', { class: 'swatch swatch-gap' }), hasUnusable ? 'No usable accounts for that year' : 'No accounts in these records') : null,
      hasFix ? el('li', {}, el('span', { class: 'swatch-tag' }, 'Corrected'), 'Unit fixed, see what we found') : null,
    );
  }
  renderTable(story);
}

// One table for both charts: the same figures without the drawing.
function renderTable(story) {
  const head = ['Year', 'Revenue', 'Profit', 'Profit as % of revenue', 'Revenue growth', 'Note'];
  const rows = story.years.map((y, i) => {
    const a = y.accounts;
    const note = !a ? (y.unusable.length ? `Accounts in the file (${words.rowsText(y.unusable)}) could not be used` : 'No accounts in these records')
      : a.unitUsed ? `Unit corrected. As filed: ${filedFigures(a)}`
        : a.replaces ? `${a.id} used; replaces ${a.replaces.id}${a.replaces.id === a.id ? ` (row ${a.replaces.row})` : ''}` : '';
    return el('tr', {},
      el('th', { scope: 'row' }, y.fy),
      el('td', { class: 'num' }, money(y.revenue)),
      el('td', { class: 'num' }, money(y.profit)),
      el('td', { class: 'num' }, y.margin === null ? '—' : percent(y.margin)),
      el('td', {}, words.growthText(y, story.years[i - 1]) || '—'),
      el('td', {}, note));
  });
  document.getElementById('figures-table').replaceChildren(
    story.years.length
      ? el('div', { class: 'table-scroll' }, el('table', {},
        el('thead', {}, el('tr', {}, ...head.map(h => el('th', { scope: 'col' }, h)))),
        el('tbody', {}, ...rows)))
      : el('p', { class: 'empty' }, 'No figures in this file.'));
}

// ---------- 3. Year by year ----------

function renderYears(story) {
  const list = document.getElementById('years-list');
  if (!story.years.length) {
    list.replaceChildren(el('li', { class: 'empty' }, 'No usable filings in this file, so there are no years to show.'));
    return;
  }
  list.replaceChildren(...story.years.map((y, i) => yearCard(y, story.years[i - 1], story)));
}

function yearCard(year, before, story) {
  const filings = story.filings.filter(f => f.fy === year.fy);   // every filing for this year, so no ID goes missing
  const found = story.problems.map((p, i) => ({ p, i })).filter(({ p }) => p.fy === year.fy);
  const leftOutHere = story.leftOut.filter(r => r.fy === year.fy).length;   // rows for this year that could not be used
  const a = year.accounts;

  return el('li', { class: a ? 'year' : 'year year-gap' },
    el('div', { class: 'year-main' },
      el('div', { class: 'year-head' },
        el('h3', {}, year.fy),
        el('ul', { class: 'tags' }, ...words.yearTags(year, story).map(t => el('li', { class: `tag tag-${t.kind}` }, t.text)))),
      a ? el('dl', { class: 'year-figures' },
        el('div', {}, el('dt', {}, 'Revenue'), el('dd', { class: 'num' }, money(year.revenue)),
          el('dd', { class: 'sub' }, words.growthText(year, before))),
        el('div', {}, el('dt', {}, year.profit < 0 ? 'Loss' : 'Profit'), el('dd', { class: 'num' }, money(year.profit)),
          el('dd', { class: 'sub' }, words.marginText(year))))
        : el('p', { class: 'year-none' }, year.unusable.length
          ? `The accounts for this year are in the file (${words.rowsText(year.unusable)}), but could not be used, so there are no figures.`
          : 'No accounts for this year in these records, so there are no figures.'),
      a?.unitUsed ? el('p', { class: 'as-filed' }, `As filed: ${filedFigures(a)}. Read as ${a.unitUsed}.`) : null),
    el('div', { class: 'year-more' },
      filings.length ? el('div', { class: 'year-part' }, el('h4', {}, 'Filings for this year'), filingList(filings, year, story))
        : el('p', { class: 'muted' }, leftOutHere
          ? `No usable filings for this year: ${words.plural(leftOutHere, 'row')} for it ${leftOutHere === 1 ? 'was' : 'were'} left out.`
          : 'No filings for this year in these records.'),
      found.length ? el('div', { class: 'year-part' }, el('h4', {}, 'Found in the data'),
        longList(found, ({ p, i }) => el('li', {}, el('a', { href: `#finding-${i}`, class: 'found-link', 'data-group': `found-${p.type}` }, icon(p.type), p.title)),
          { first: 4, className: 'found-list' })) : null,
      filings.length ? el('div', { class: 'year-ids' }, el('span', { class: 'ids-label' }, 'Filing IDs'),
        longList(filings, f => el('li', { class: 'chip' }, el('span', { class: 'mono' }, f.id), ` ${f.form}`), { first: 8, className: 'chips' })) : null),
  );
}

// The year's filings in date order. A repayment sits under its loan when both are in this year.
function filingList(filings, year, story) {
  const loanIds = new Set(filings.filter(f => f.form === 'Loan registered').map(f => f.id));
  const isNested = f => f.form === 'Loan repaid' && loanIds.has(f.loanId);
  const line = f => el('li', { class: isNested(f) ? 'filing nested' : 'filing' },
    el('span', { class: 'when' }, dateText(f.filed)),
    el('span', { class: 'what' }, words.filingText(f, year), ...warnings(f, story)));
  const lines = [];
  for (const f of filings.filter(f => !isNested(f))) {
    lines.push(f);
    if (f.form === 'Loan registered') lines.push(...filings.filter(r => isNested(r) && r.loanId === f.id));
  }
  return longList(lines, line, { first: 6, className: 'filings' });
}

// A warning next to a filing that has been flagged
function warnings(f, story) {
  return story.problems
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.type === 'flag' && p.ids.includes(f.id) && p.title !== 'Row left out')
    .filter(({ p }) => p.title !== 'Repayment dated before the loan was registered' || f.form === 'Loan repaid')
    .map(({ p, i }) => el('a', { href: `#finding-${i}`, class: 'warning', 'data-group': 'found-flag' }, icon('flag'), p.title));
}

// ---------- 4. What we found ----------

function renderFindings(story) {
  document.getElementById('found-body').replaceChildren(
    tally(story),
    ...Object.entries(words.TYPES).map(([type, info]) => findingGroup(type, info, story)),
  );
}

// Every row is accounted for, written like a sum: used + counted once + left out = rows in the file
function tally(story) {
  const leftOut = story.leftOut.length;
  const line = (op, count, label, extra = null, className = null) => el('p', { class: className },
    el('span', { class: 'op' }, op), el('strong', {}, count.toLocaleString('en-IN')), el('span', {}, label, extra));
  return el('div', { class: 'tally', role: 'group', 'aria-labelledby': 'tally-h' },
    el('p', { class: 'tally-title', id: 'tally-h' }, 'Every row of the file is accounted for'),
    line('', story.filings.length, 'shown on this page'),
    line('+', story.merged, story.merged === 1 ? 'duplicate counted once' : 'duplicates counted once'),
    line('+', leftOut, leftOut === 1 ? 'row left out' : 'rows left out', leftOut ? el('a', { href: '#left-out', class: 'tally-link' }, 'See why') : null),
    line('=', story.rowsInFile, story.rowsInFile === 1 ? 'row in the file' : 'rows in the file', null, 'tally-total'));
}

function findingGroup(type, info, story) {
  const items = story.problems.map((p, i) => ({ p, i })).filter(({ p }) => p.type === type);
  const group = el('section', { class: `group group-${type}`, id: `found-${type}`, 'aria-labelledby': `found-${type}-h` },
    el('h3', { id: `found-${type}-h` }, icon(type), `${info.label} (${items.length.toLocaleString('en-IN')})`),
    el('p', { class: 'rule' }, info.rule));
  if (!items.length) {
    group.append(el('p', { class: 'muted' }, 'Nothing of this kind in this file.'));
    return group;
  }
  // Same-title problems go together; a long run shows its first few and a button for the rest.
  const runs = new Map();
  for (const item of items) runs.set(item.p.title, [...(runs.get(item.p.title) || []), item]);
  for (const [title, run] of runs) {
    const leftOut = title === 'Row left out';
    if (run.length > 3 || leftOut) group.append(el('h4', { class: 'run-title', id: leftOut ? 'left-out' : null }, words.runTitle(title, run.length)));
    group.append(longList(run, ({ p, i }) => finding(p, i), { first: leftOut ? 10 : 3, className: 'findings' }));
  }
  return group;
}

function finding(p, i) {
  return el('li', { class: 'finding', id: `finding-${i}` },
    el('div', { class: 'finding-head' }, el('h5', {}, p.title), p.fy ? el('span', { class: 'fy' }, p.fy) : null),
    el('dl', { class: 'compare' },
      el('div', {}, el('dt', {}, 'As filed'), el('dd', { class: p.title === 'Row left out' ? 'mono' : null }, p.filed)),
      el('div', {}, el('dt', {}, 'We show'), el('dd', {}, p.shown))),
    el('p', { class: 'detail' }, p.detail),
    p.ids.length ? el('p', { class: 'finding-ids' }, p.ids.length === 1 ? 'Filing ' : 'Filings ',
      ...p.ids.flatMap((id, k) => [k ? ', ' : '', el('span', { class: 'mono' }, id)])) : null);
}
