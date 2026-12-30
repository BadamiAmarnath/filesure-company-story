// app.js: starts the page. Loads filings.json, draws it, and runs the "Try your own file" box.

import { loadStory, buildStory, MAX_CHARS } from './clean.js';
import { renderStory } from './page.js';
import { SAMPLES } from './samples.js';
import { el, fill } from './dom.js';
import { plural } from './words.js';

const DEFAULT_FILE = 'filings.json';   // a relative path, so it also works at github.io/<repo>/
let demo = null;                       // the demo company's story, kept for "Back to …"

const textBox = document.getElementById('file-text');
const picker = document.getElementById('file-pick');
const message = document.getElementById('try-message');
const banner = document.getElementById('banner');

start();

async function start() {
  const story = await loadStory(DEFAULT_FILE);
  if (story.error) {
    document.getElementById('summary').replaceChildren(el('div', { class: 'load-error', role: 'alert' },
      el('h1', {}, 'The company file could not be loaded'),
      el('p', {}, story.error),
      el('p', {}, 'You can still try your own file at the bottom of this page.')));
    return;
  }
  demo = story;
  renderStory(story);
}

// Show a file's story. If the file can't be read, say why and keep the last good story on screen.
function showFile(text, name) {
  const story = buildStory(text);
  if (story.error) {
    say(`${name[0].toUpperCase()}${name.slice(1)} can't be shown. ${story.error}`, 'error');
    return;
  }
  renderStory(story);
  const out = story.leftOut.length;
  const why = () => el('a', { href: '#left-out' }, `See why ${out === 1 ? 'it was' : 'they were'} left out`);
  say([
    `Showing ${name} above: ${plural(story.rowsInFile, 'row')} read, ${story.filings.length.toLocaleString('en-IN')} shown, ` +
    `${story.merged ? `${plural(story.merged, 'duplicate')} counted once` : 'no duplicates'}, ` +
    `${out ? `${plural(out, 'row')} left out` : 'no rows left out'}. `,
    out ? why() : null,
  ], 'ok');
  fill(banner,
    el('p', {}, el('strong', {}, `You are looking at ${name}.`), ' This is not the demo company.',
      out ? [` ${plural(out, 'row')} could not be used. `, why()] : null),
    demo ? el('button', { type: 'button', class: 'button', id: 'back' }, `Back to ${demo.company}`) : null);
  banner.hidden = false;
  banner.focus();   // the story changed above; move there so keyboard and screen reader users follow
}

function say(parts, kind) {
  message.className = `message message-${kind}`;
  fill(message, parts);
}

// ---------- The "Try your own file" controls ----------

document.getElementById('show-text').addEventListener('click', () => showFile(textBox.value, 'your file'));

picker.addEventListener('change', async () => {
  const file = picker.files[0];
  picker.value = '';   // so the same file can be chosen again
  if (!file) return;
  if (file.size > MAX_CHARS) {   // checked before reading, so a huge file never slows the page
    say(`"${file.name}" can't be shown. This file is too big (over 2 MB). Please use a smaller file.`, 'error');
    return;
  }
  const text = await file.text();
  textBox.value = text.length <= 300_000 ? text : '';   // very big files are not copied into the box
  showFile(text, `your file "${file.name}"`);
});

const sampleRow = document.getElementById('samples');
for (const sample of SAMPLES) {
  const button = el('button', { type: 'button', class: 'button button-quiet' }, sample.label);
  button.addEventListener('click', () => {
    const text = sample.text();
    textBox.value = text;
    showFile(text, sample.name);
  });
  sampleRow.append(button);
}

banner.addEventListener('click', e => {
  if (e.target.id !== 'back') return;
  renderStory(demo);
  banner.hidden = true;
  say('', 'ok');
  document.getElementById('summary').scrollIntoView();
});

// A link to a finding that is still folded away (in a very long list) goes to its group instead.
document.addEventListener('click', e => {
  const link = e.target.closest('a[href^="#finding-"], a[href="#left-out"]');
  if (link && !document.querySelector(link.getAttribute('href'))) {
    e.preventDefault();
    document.getElementById(link.dataset.group || 'found').scrollIntoView();
  }
});
