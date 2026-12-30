// dom.js: small helpers for building the page safely.
// Everything from the file goes in as text (never as HTML), so a pasted file can't inject code.

const NS = 'http://www.w3.org/2000/svg';

// el('p', { class: 'note' }, 'Some text', otherNode) → <p class="note">Some text…</p>
// Empty children (null, false, '') are skipped, so parts of the page can be optional.
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value !== null && value !== undefined && value !== false) node.setAttribute(name, value === true ? '' : value);
  }
  return fill(node, ...children);
}

// Replace what is inside a node. (The browser's own replaceChildren would write null as the word "null".)
export function fill(node, ...children) {
  const parts = children.flat().filter(c => c !== null && c !== undefined && c !== false && c !== '');
  node.replaceChildren(...parts.flatMap(c => (typeof c === 'string' ? keepTogether(c) : [c])));
  return node;
}

// A financial year ("2024-25") or an amount ("₹11.25 crore") is never split across two lines.
// Only the display changes: copied text stays the same.
const TOGETHER = /(\b\d{4}-\d{2}\b(?!-)|−?₹[\d,.]+(?: crore| lakh)?)/;
function keepTogether(text) {
  return text.split(TOGETHER)
    .map((part, i) => (i % 2 ? Object.assign(document.createElement('span'), { className: 'together', textContent: part }) : part))
    .filter(part => part !== '');
}

// A list that shows the first few items and a button for the rest (adding `step` at a time),
// so a huge file stays fast but nothing is hidden for good.
export function longList(items, draw, { first = 5, step = 200, tag = 'ul', className = '', id = null } = {}) {
  const list = el(tag, { class: className, id });
  const more = el('button', { type: 'button', class: 'more' });
  let shown = 0;
  const showNext = count => {
    const next = items.slice(shown, shown + count);
    list.append(...next.map(draw));
    shown += next.length;
    const left = items.length - shown;
    more.hidden = left === 0;
    more.textContent = left > step ? `Show ${step} more (${left.toLocaleString('en-IN')} left)` : `Show ${left.toLocaleString('en-IN')} more`;
  };
  more.addEventListener('click', () => showNext(step));
  showNext(first);
  return items.length > first ? el('div', { class: 'long-list' }, list, more) : list;
}

// Small icons for the four kinds of problem (and "info"). Colour and a text label always go together.
export function icon(kind) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('class', `icon icon-${kind}`);
  svg.setAttribute('aria-hidden', 'true');
  const shapes = {
    fixed: [['circle', { cx: 8, cy: 8, r: 7 }], ['path', { d: 'M4.8 8.3 7 10.4 11.2 5.9', class: 'mark' }]],
    flag: [['path', { d: 'M8 1.5 15 14H1Z' }], ['path', { d: 'M8 6v3.6M8 11.6v.1', class: 'mark' }]],
    gap: [['circle', { cx: 8, cy: 8, r: 6.2, class: 'ring' }]],
    check: [['circle', { cx: 8, cy: 8, r: 7 }], ['path', { d: 'M6.1 6.2a2 2 0 1 1 2.6 1.9c-.5.2-.7.5-.7 1v.5M8 11.6v.1', class: 'mark' }]],
    info: [['circle', { cx: 8, cy: 8, r: 7 }], ['path', { d: 'M8 7.4v4M8 4.6v.1', class: 'mark' }]],
  };
  for (const [tag, attrs] of shapes[kind]) {
    const shape = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) shape.setAttribute(k, v);
    svg.append(shape);
  }
  return svg;
}
