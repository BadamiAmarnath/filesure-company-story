// chart.js: a bar chart drawn by hand in SVG (no chart library).
//
//   barChart(box, readout, bars, { name, selected })
//
// bars: one per financial year, { label: '2023-24', value: rupees or null, tag: 'Corrected' or '',
//        gap: text inside an empty year, tip: { fy, value, note } }.
// The chart measures its box and draws in real pixels, so text stays readable on a phone,
// and it redraws itself when the box changes width. Tapping, hovering or focusing a year
// writes that year's exact figure into `readout`, above the chart. Figures are shown there,
// not on the bars, so a number can never look as if it belongs to the bar next to it.

import { tickText } from './format.js';
import { el } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const LEFT = 48, RIGHT = 6;   // room for the ₹ labels on the left
const TOP = 32;               // room above the bars for the "Corrected" tag
const BOTTOM = 26;            // room for the year labels
const MIN_SLOT = 22;          // narrowest space per year; with less room the chart scrolls sideways
const BAR_MAX = 24;           // bars are never wider than 24px

export function barChart(box, readout, bars, { name, selected }) {
  let current = selected >= 0 ? selected : bars.length - 1;
  let width = 0;

  function draw() {
    width = box.clientWidth;
    const hadFocus = box.contains(document.activeElement);
    const n = bars.length;
    const plotH = width < 480 ? 190 : 220;
    const fullW = Math.max(width, LEFT + RIGHT + n * MIN_SLOT);   // wider than the box only when there are many years
    const slot = (fullW - LEFT - RIGHT) / n;
    const barW = Math.min(BAR_MAX, slot * 0.6);

    // The scale: nice round steps that cover every value and zero
    const values = bars.map(b => b.value).filter(v => v !== null);
    const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values));
    const top = ticks[ticks.length - 1], bottom = ticks[0];
    const y = v => TOP + ((top - v) / (top - bottom)) * plotH;
    const mid = i => LEFT + slot * (i + 0.5);

    const height = TOP + plotH + BOTTOM;
    const svg = make('svg', { width: fullW, height, role: 'group', 'aria-label': `${name} by financial year` });
    const scroller = el('div', { class: 'chart-scroll' }, svg);
    // The ₹ labels get their own layer on the left, so they stay in view when a long chart scrolls sideways
    const axis = make('svg', { class: 'axis', width: LEFT, height, 'aria-hidden': 'true' });
    axis.append(make('rect', { class: 'axis-bg', width: LEFT - 2, height }));
    box.replaceChildren(scroller, axis);   // in the page now, so text can be measured below

    // Grid lines with their ₹ labels
    for (const t of ticks) {
      svg.append(make('line', { class: t === 0 ? 'zero' : 'grid', x1: LEFT, x2: fullW - RIGHT, y1: y(t), y2: y(t) }));
      axis.append(make('text', { class: 'tick', x: LEFT - 6, y: y(t) + 4, 'text-anchor': 'end' }, tickText(t)));
    }

    // One group per year: a big invisible hit area, the bar (or the gap), and the year label
    const labelEvery = slot < 30 ? 2 : 1;                 // on narrow screens, label every other year
    const shortLabels = slot < 56;                        // "16-17" instead of "2016-17"
    const slots = bars.map((bar, i) => {
      const g = make('g', { class: 'slot', role: 'button', tabindex: -1, 'aria-label': `${bar.label}, ${name.toLowerCase()}` });
      g.append(make('rect', { class: 'hit', x: LEFT + slot * i, y: TOP - 6, width: slot, height: plotH + BOTTOM + 6 }));
      if (bar.value === null) {
        // A year with no accounts: an empty band, labelled. Never drawn as zero.
        const w = Math.max(barW, Math.min(slot - 4, 30));
        g.append(make('rect', { class: 'gap', x: mid(i) - w / 2, y: TOP, width: w, height: plotH, rx: 4 }));
        g.append(make('text', { class: 'gap-label', transform: `translate(${mid(i) + 4}, ${TOP + plotH / 2}) rotate(-90)`, 'text-anchor': 'middle' }, bar.gap || 'No accounts'));
      } else {
        g.append(make('path', { class: bar.value < 0 ? 'bar loss' : 'bar', d: barPath(mid(i) - barW / 2, barW, y(0), y(bar.value)) }));
      }
      if (i % labelEvery === (n - 1) % labelEvery) {   // the latest year always gets a label
        const label = shortLabels ? bar.label.slice(2) : bar.label;
        g.append(make('text', { class: slot < 34 ? 'year small' : 'year', x: mid(i), y: TOP + plotH + 18, 'text-anchor': 'middle' }, label));
      }
      g.addEventListener('click', () => select(i));
      g.addEventListener('focus', () => select(i));
      g.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') select(i); });
      svg.append(g);
      return g;
    });

    // Tags ("Corrected") sit in their own row at the top, with a thin line down to the bar
    bars.forEach((bar, i) => {
      if (!bar.tag || bar.value === null) return;
      const text = make('text', { class: 'tag-text', y: 17, 'text-anchor': 'middle' }, bar.tag);
      svg.append(text);
      const w = text.getComputedTextLength() + 14;
      const x = Math.min(Math.max(mid(i), LEFT + w / 2), fullW - RIGHT - w / 2);   // keep it inside the chart
      text.setAttribute('x', x);
      svg.insertBefore(make('rect', { class: 'tag-box', x: x - w / 2, y: 4, width: w, height: 18, rx: 9 }), text);
      svg.append(make('line', { class: 'tag-line', x1: mid(i), x2: mid(i), y1: 22, y2: y(Math.max(bar.value, 0)) - 3 }));
    });

    // Keyboard: left and right arrows move between years
    svg.addEventListener('keydown', e => {
      const step = { ArrowLeft: -1, ArrowRight: 1, Home: -n, End: n }[e.key];
      if (!step) return;
      e.preventDefault();
      select(Math.min(n - 1, Math.max(0, current + step)), true);
    });

    function select(i, focus = false) {
      current = i;
      slots.forEach((g, j) => {
        g.classList.toggle('on', j === i);
        g.setAttribute('tabindex', j === i ? 0 : -1);   // one tab stop per chart; arrows do the rest
      });
      const tip = bars[i].tip;
      readout.replaceChildren(
        el('span', { class: 'readout-fy' }, tip.fy),
        el('strong', { class: 'readout-value' }, tip.value),
        el('span', { class: 'readout-note' }, tip.note),
      );
      if (focus) slots[i].focus();
    }
    select(current, hadFocus);
    if (fullW > width) scroller.scrollLeft = mid(current) - width / 2;   // a long chart opens at the chosen year
  }

  draw();
  // Redraw when the width changes (phone turned sideways, window resized). One watcher per box.
  box.watcher?.disconnect();
  box.watcher = new ResizeObserver(() => { if (box.clientWidth !== width) draw(); });
  box.watcher.observe(box);
}

// Round steps for the scale: (−22.6 lakh, 1.02 crore) → −25 L, 0, 25 L, … 1.25 Cr. At most `most` steps.
export function niceTicks(low, high, most = 6) {
  if (low === high) high = low + 100000;   // flat data still gets a scale
  const power = 10 ** Math.floor(Math.log10((high - low) / most));
  const step = [1, 2, 2.5, 5, 10, 20].map(m => m * power)
    .find(s => Math.ceil(high / s) - Math.floor(low / s) <= most);
  const ticks = [];
  for (let k = Math.floor(low / step); k <= Math.ceil(high / step); k++) ticks.push(Math.round(k * step));
  return ticks;
}

// A bar with rounded corners at its value end and a square end on the zero line.
function barPath(x, w, y0, y1) {
  const up = y1 < y0 ? 1 : -1;
  const r = Math.min(4, w / 2, Math.abs(y0 - y1));   // a tiny bar gets tiny corners
  return `M${x},${y0} V${y1 + up * r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 + up * r} V${y0} Z`;
}

// Create an SVG element. Text always goes in as text.
function make(tag, attrs, text) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}
