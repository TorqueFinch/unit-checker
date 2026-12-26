// Walks through the work from top to bottom and remembers the units of each symbol.
import { evaluate, parseUnits, normalize, missing, UnitError, UnknownSymbol, Unreadable } from './parser.js';
import { sameDim, describe, isPlain, TEMPERATURE } from './units.js';

const SYMBOL = /^[\p{L}_][\p{L}\p{N}_']*$/u;
const DECLARATION = /^[\p{L}_][\p{L}\p{N}_']*\s*:\s*[^=:\s][^=:]*$/u;
const ROUNDING = 0.02;
const CONVERSION_MATCH = 0.02;
const CONVERSION_FACTORS = [
  10, 100, 1e3, 1e4, 1e6, 1e9, 1e12, 60, 3600, 3.6, 12, 144, 25.4, 2.54, 0.3048,
  4.44822, 6894.76, 9.80665, 32.174, 57.2958, 39.3701, 1.60934,
];
const TURN = 2 * Math.PI;
const PER_SECOND = [0, 0, -1, 0, 0, 0, 0];
const NEW_PROBLEM = /^(-{3,}|={3,}|#+\s*(problem|question|exercise|prob|q)\b.*)$/i;
const LITERAL = /^[-+]?[\d.,]+(?:[eE][+-]?\d+)?\s*([\p{L}°].*)$/u;
const LB_NOTE = 'I read lb as a force. If yours is a mass, write lbm.';
const ROTATION_NOTE = 'The units are fine. The sizes differ by the factor between turns and radians. I already count 1 rpm as 2π/60 rad/s, so if this line converts it by hand, it can be right.';

const stripComment = (line) => line.replace(/\/\/.*$/, '').replace(/^\s*#.*$/, '').trim();
const close = (a, b, tolerance) => Math.abs(a - b) <= tolerance * Math.max(Math.abs(a), Math.abs(b));

function isConversionSlip(a, b) {
  if (!a || !b) return false;
  const ratio = Math.abs(a / b);
  return CONVERSION_FACTORS.some((f) => close(ratio, f, CONVERSION_MATCH) || close(ratio, 1 / f, CONVERSION_MATCH));
}

// Turns, radians, rpm and Hz share the same units, so a size gap between them may be correct work.
function isRotationFactor(left, right) {
  const ratio = Math.abs(left.value / right.value);
  const matches = (f) => close(ratio, f, 0.005) || close(ratio, 1 / f, 0.005);
  return matches(60 / TURN) || (sameDim(left.dim, PER_SECOND) && matches(TURN));
}

function compare(left, right, leftName, rightName) {
  if (!sameDim(left.dim, right.dim)) {
    throw new UnitError('mismatch',
      `The two sides don't match. ${leftName} is ${describe(left.dim)}, but ${rightName} is ${describe(right.dim)}.`,
      missing(left.dim, right.dim, leftName, rightName));
  }
  const sizesKnown = Number.isFinite(left.value) && Number.isFinite(right.value);
  if (!sizesKnown || close(left.value, right.value, ROUNDING)) return null;
  if (isRotationFactor(left, right)) return ROTATION_NOTE;
  if (isConversionSlip(left.value, right.value)) {
    throw new UnitError('conversion',
      `The kind of unit is right, but the size looks off by a conversion. ${leftName} and ${rightName} are not the same amount.`,
      'Look for a prefix such as milli or kilo, or a unit such as minutes or inches, that was not converted. Squared and cubed units need the conversion squared or cubed too.');
  }
  return "The units are fine, but the numbers on the two sides don't match. Check your arithmetic.";
}

// "25 + 273" has no written unit. It is a temperature if the symbol or the other side says so.
function readTemperatures(sides, symbol) {
  const expected = /^[Ttθ]/u.test(symbol ?? '') || sides.some((s) => sameDim(s.dim, TEMPERATURE));
  return sides.map((s) => (expected && s.mayBeTemperature && isPlain(s.dim) ? { ...s, dim: TEMPERATURE } : s));
}

const writtenUnit = (text) => LITERAL.exec(text)?.[1].replace(/\s/g, '') ?? null;

// "m = 5 kg" after "m = 2 kg", or "x = x + 1 m", gives the symbol a new value on purpose.
function givesNewValue(parts, known) {
  if (!known || parts.length !== 2) return false;
  const unit = writtenUnit(parts[1]);
  const usesItself = parts[1].split(/[^\p{L}\p{N}_']+/u).includes(parts[0]);
  return (unit !== null && unit === known.unit) || (unit === null && usesItself);
}

// In E = m*g*h = 2*9.81*3 = 58.86 J, the middle step just leaves the units out.
function dropsUnits(text, index, parts) {
  return index > 0 && index < parts.length - 1 && /\d/.test(text) && !/\p{L}|°/u.test(text);
}

// 1/2 s can mean half a second or one over two seconds. If one reading fails, try the other.
function checkEquation(parts, vars) {
  try {
    return readEquation(parts, vars, false);
  } catch (error) {
    if (!(error instanceof UnitError) || !parts.some((p) => /\d\s*\/\s*[\d.]+\s*[\p{L}°]/u.test(p))) throw error;
    try {
      return readEquation(parts, vars, true);
    } catch {
      throw error;
    }
  }
}

function readEquation(written, vars, flipFractions) {
  const lastHasUnits = /\p{L}|°/u.test(written.at(-1));
  const parts = written.filter((text, i) => !(lastHasUnits && dropsUnits(text, i, written)));
  const skipped = parts.length < written.length ? ' I skipped the step written without units.' : '';
  const symbol = SYMBOL.test(parts[0]) ? parts[0] : null;
  const isNew = symbol !== null && !vars.has(symbol);
  const replaces = symbol !== null && givesNewValue(parts, vars.get(symbol));
  const read = (isNew ? parts.slice(1) : parts).map((text) => ({ text, ...evaluate(text, vars, flipFractions) }));
  const sides = readTemperatures(replaces ? [{ ...read[0], value: NaN }, read[1]] : read, symbol);
  const notes = sides.slice(1).map((side, i) => compare(sides[i], side, `"${sides[i].text}"`, `"${side.text}"`));
  const note = notes.find(Boolean) ?? null;
  const first = sides[0];
  // The first known size stays, so a later rounded value does not replace it.
  const alreadySized = !isNew && !replaces && symbol !== null && Number.isFinite(vars.get(symbol).value);
  const value = isNew ? first.value : sides[1]?.value ?? first.value;
  const nextVars = symbol !== null && !alreadySized ? new Map([...vars, [symbol, { dim: first.dim, value, unit: parts.length === 2 ? writtenUnit(parts[1]) : null }]]) : vars;
  const message = note ?? `${symbol ?? 'Both sides'}: ${describe(first.dim)}${skipped && `.${skipped}`}`;
  return { vars: nextVars, result: { status: note ? 'note' : 'ok', message } };
}

function checkDeclaration(line, vars) {
  const [symbol, units] = line.split(':').map((s) => s.trim());
  const declared = parseUnits(units);
  const known = vars.get(symbol);
  if (known) compare(known, declared, `"${symbol}"`, `"${units}"`);
  return {
    vars: known ? vars : new Map([...vars, [symbol, declared]]),
    result: { status: 'ok', message: `${symbol}: ${describe(declared.dim)}` },
  };
}

function explainFailure(error) {
  if (error instanceof UnitError) return { status: 'error', kind: error.kind, message: error.message, hint: error.hint };
  if (error instanceof UnknownSymbol) {
    const s = error.symbol;
    return { status: 'unknown', message: `I don't know "${s}" yet. If it is your symbol, add a line above, like ${s} = 5 m, or ${s} : m if you have no number. If it is a unit, try its standard short form.` };
  }
  if (error instanceof Unreadable) return { status: 'unreadable', message: error.message };
  throw error;
}

function checkLine(raw, vars) {
  if (NEW_PROBLEM.test(raw.trim())) return { vars: new Map(), result: { status: 'blank', message: '' } };
  const line = normalize(stripComment(raw));
  if (!line) return { vars, result: { status: 'blank', message: '' } };
  const isDeclaration = DECLARATION.test(line);
  if (!line.includes('=') && !isDeclaration) {
    return { vars, result: { status: 'skipped', message: 'Skipped: there is no "=" in this line.' } };
  }
  try {
    return isDeclaration ? checkDeclaration(line, vars) : checkEquation(line.split('=').map((s) => s.trim()), vars);
  } catch (error) {
    return { vars, result: explainFailure(error) };
  }
}

function afterMistake(raw) {
  return stripComment(raw)
    ? { status: 'later', message: 'Not checked yet. Fix the line above first.' }
    : { status: 'blank', message: '' };
}

export function checkWork(text) {
  const start = { vars: new Map(), lines: [], firstError: null };
  const end = text.split(/\r?\n/).reduce((state, raw, index) => {
    if (state.firstError) return { ...state, lines: [...state.lines, afterMistake(raw)] };
    const { vars, result } = checkLine(raw, state.vars);
    if (result.status !== 'error') return { ...state, vars, lines: [...state.lines, result] };
    const usesLb = /(^|[^\p{L}])lb(?![\p{L}])/mu.test(text.split(/\r?\n/).slice(0, index + 1).join('\n'));
    const message = usesLb && ['mismatch', 'add'].includes(result.kind) ? `${result.message} ${LB_NOTE}` : result.message;
    const failed = { ...result, message };
    return { vars, lines: [...state.lines, failed], firstError: { line: index + 1, ...failed } };
  }, start);
  return { lines: end.lines, firstError: end.firstError };
}
