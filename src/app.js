// Connects the page to the checker. User text is only ever added as text, never as HTML.
import { checkWork } from './checker.js';
import { EXAMPLES } from './examples.js';

const MIN_ROWS = 10;
const MARKS = { ok: '✓', note: '!', error: '✗', unknown: '?', unreadable: '?', skipped: '–', later: '', blank: '' };
const $ = (id) => document.getElementById(id);
const [work, gutter, verdict, linesArea, linesList] = ['work', 'gutter', 'verdict', 'lines-area', 'lines'].map($);
const [hintArea, hintButton, hint, exampleMenu] = ['hint-area', 'hint-button', 'hint', 'example'].map($);

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function drawGutter(results = []) {
  const count = Math.max(MIN_ROWS, work.value.split('\n').length);
  work.rows = count;
  gutter.replaceChildren(...Array.from({ length: count }, (_, i) => {
    const status = results[i]?.status ?? 'blank';
    const row = element('li', '', status);
    row.append(element('span', String(i + 1)), element('b', MARKS[status]));
    return row;
  }));
}

function summarize({ lines, firstError }) {
  if (firstError) {
    return {
      style: 'error',
      title: `Look at line ${firstError.line}`,
      code: work.value.split('\n')[firstError.line - 1].trim(),
      text: [firstError.message, 'If this line looks right to you, the slip may be earlier. The list below shows the units I gave each symbol.'],
    };
  }
  const count = (...statuses) => lines.filter((l) => statuses.includes(l.status)).length;
  const unread = count('unknown', 'unreadable');
  const checked = count('ok', 'note');
  if (unread) return { style: 'partial', title: `${unread} ${unread === 1 ? 'line needs' : 'lines need'} your help`, text: ["I couldn't check everything. The list below says what I need."] };
  if (!checked) return { style: '', title: 'No equations found', text: ['Type a line with "=" in it, like m = 2 kg.'] };
  if (count('note')) return { style: 'partial', title: 'Units match, but check your numbers', text: ['The list below shows which line to look at.'] };
  return { style: 'ok', title: 'No unit mistakes found', text: ['The units agree on every line I checked. That does not prove the formula is right.'] };
}

function drawVerdict({ style, title, code, text }) {
  const heading = element('p');
  heading.append(element('strong', title));
  verdict.className = `verdict ${style}`;
  verdict.replaceChildren(heading, ...(code ? [element('code', code)] : []), ...text.map((t) => element('p', t)));
}

function drawLines(lines) {
  const rows = lines.map((l, i) => ({ ...l, number: i + 1 })).filter((l) => l.status !== 'blank');
  linesList.replaceChildren(...rows.map((l) => {
    const item = element('li');
    item.append(element('span', `Line ${l.number}. `), l.message);
    return item;
  }));
  linesArea.hidden = rows.length === 0;
}

function setHint(text) {
  hintArea.hidden = !text;
  hint.hidden = true;
  hint.textContent = text;
  hintButton.textContent = 'Show a hint';
  hintButton.setAttribute('aria-expanded', 'false');
}

function check() {
  const result = checkWork(work.value);
  drawGutter(result.lines);
  drawVerdict(summarize(result));
  drawLines(result.lines);
  setHint(result.firstError?.hint ?? '');
  hasResult = true;
}

function clearResult(message) {
  drawGutter();
  verdict.className = 'verdict';
  verdict.replaceChildren(element('p', message));
  linesArea.hidden = true;
  setHint('');
}

let hasResult = false;
work.addEventListener('input', () => {
  // Say this once, not on every key, so screen readers don't repeat it.
  if (hasResult) clearResult('Your work changed. Check it again when you are ready.');
  else drawGutter();
  hasResult = false;
});
work.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
  event.preventDefault();
  check();
});
$('check').addEventListener('click', check);
hintButton.addEventListener('click', () => {
  hint.hidden = !hint.hidden;
  hintButton.textContent = hint.hidden ? 'Show a hint' : 'Hide the hint';
  hintButton.setAttribute('aria-expanded', String(!hint.hidden));
});
exampleMenu.append(...EXAMPLES.map((example, i) => {
  const option = element('option', example.name);
  option.value = String(i);
  return option;
}));
exampleMenu.addEventListener('change', () => {
  const example = EXAMPLES[Number(exampleMenu.value)];
  if (exampleMenu.value === '' || !example) return;
  if (work.value.trim() && !EXAMPLES.some((e) => e.text === work.value) && !window.confirm('Replace your work with this example?')) {
    exampleMenu.value = '';
    return;
  }
  work.value = example.text;
  clearResult('Example loaded. Press "Check my units".');
});

drawGutter();
