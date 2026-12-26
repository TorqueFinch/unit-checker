// Turns one side of an equation into a size and units, and stops at the first unit mistake.
import { UNITS, NONE, TEMPERATURE, unitAfterNumber, addDim, subDim, scaleDim, sameDim, isPlain, describe } from './units.js';

export class UnitError extends Error {
  constructor(kind, message, hint = '') { super(message); this.kind = kind; this.hint = hint; }
}
export class UnknownSymbol extends Error {
  constructor(name) { super(name); this.symbol = name; }
}
export class Unreadable extends Error {}

const MAX_DEPTH = 100;
const CONSTANTS = new Map([['pi', Math.PI], ['π', Math.PI]]);
const PLAIN_FUNCTIONS = new Map([
  ['sin', Math.sin], ['cos', Math.cos], ['tan', Math.tan], ['asin', Math.asin], ['acos', Math.acos], ['atan', Math.atan],
  ['exp', Math.exp], ['ln', Math.log], ['log', Math.log10], ['log10', Math.log10],
]);
const KEEP_UNITS = new Map([['abs', 1], ['sqrt', 0.5], ['cbrt', 1 / 3]]);
// Shifts between temperature scales, such as T + 273.15. These carry no written unit.
const TEMPERATURE_SHIFTS = [273.15, 273, 459.67, 460, 32];
const isShift = (q) => isPlain(q.dim) && TEMPERATURE_SHIFTS.includes(Math.abs(q.value));
const isKelvinShift = (q) => isShift(q) && Math.abs(q.value) !== 32;
// 1/4 in is a fraction of an inch, but 1/0.02 s is one divided by 0.02 s.
const FRACTION_BOTTOMS = ['2', '3', '4', '8', '16', '32', '64'];
const isFunction = (n) => PLAIN_FUNCTIONS.has(n) || KEEP_UNITS.has(n);

const SUPERSCRIPTS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
// People write N-m and kJ/kg-K with a dash that means "times", not minus.
const DASHED_PRODUCT = /(\d\s*|:\s*)(k?N|lbf?|kip|ft|in)-(m|ft|in|lbf?|kip|s)\b/g;
const DASHED_BOTTOM = /((?:\d|:)\s*\p{L}+)\/\s*(kg|g|k?mol|lbm|lb|m\^2|ft\^2|m|ft)-(K|°[CFR]|deg[CFR])(?![\p{L}\p{N}])/gu;
export function normalize(text) {
  return text
    .replace(/⁻?[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (s) => '^' + [...s].map((c) => (c === '⁻' ? '-' : SUPERSCRIPTS.indexOf(c))).join(''))
    .replace(/[−–]/g, '-').replace(/[×·⋅]/g, '*').replace(/÷/g, '/').replace(/μ/g, 'µ').replace(/Ω/g, 'Ω')
    .replace(/√/g, 'sqrt').replace(/\*\*/g, '^')
    .replace(/℃/g, '°C').replace(/℉/g, '°F').replace(/º/g, '°').replace(/°(?![CFR])/g, ' deg')
    .replace(/(?<![\d.^])(\d+)\s*([½¼¾])/g, (_, whole, part) => `(${whole}+${{ '½': '1/2', '¼': '1/4', '¾': '3/4' }[part]})`)
    .replace(/(?<![\d.^])(\d+)\s+(\d+)\/(\d+)(?![\d.])/g, '($1+$2/$3)')
    .replace(/½/g, '(1/2)').replace(/¼/g, '(1/4)').replace(/¾/g, '(3/4)').replace(/(\d)\s*%/g, '$1*0.01')
    .replace(DASHED_PRODUCT, '$1$2*$3').replace(DASHED_BOTTOM, '$1/($2*$3)');
}

const TOKEN = /\s*(?:((?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|(°[CFR]|[\p{L}_][\p{L}\p{N}_']*)|([-+*/^()]))/uy;

export function tokenize(source) {
  const text = normalize(source).trimEnd();
  const tokens = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const from = TOKEN.lastIndex;
    const m = TOKEN.exec(text);
    if (!m) throw new Unreadable(`I can't read "${text.slice(from).trim().slice(0, 12)}" in this line.`);
    const spaced = /^\s/.test(m[0]);
    if (m[1]) tokens.push({ type: 'num', text: m[1], value: Number(m[1].replace(/,/g, '')), spaced });
    else if (m[2]) tokens.push({ type: 'name', text: m[2], spaced });
    else tokens.push({ type: 'op', text: m[3], spaced });
  }
  return tokens;
}

function ambiguous(number, name) {
  return new UnitError('ambiguous',
    `I can't tell if "${name}" means the unit or your own symbol ${name}. Write ${number}*${name} for your symbol, or (${number} ${name}) for the unit.`);
}

class Parser {
  constructor(tokens, vars, flipFractions = false) {
    this.tokens = tokens; this.vars = vars; this.flipFractions = flipFractions;
    this.pos = 0; this.depth = 0; }

  peek(offset = 0) { return this.tokens[this.pos + offset]; }
  isOp(text, offset = 0) { const t = this.peek(offset); return t?.type === 'op' && t.text === text; }
  take() { this.pos += 1; return this.tokens[this.pos - 1]; }
  nested(parse) {
    this.depth += 1;
    if (this.depth > MAX_DEPTH) throw new Unreadable('This line has too many brackets or signs for me to read.');
    const result = parse();
    this.depth -= 1;
    return result;
  }

  parseAll() {
    if (!this.tokens.length) throw new Unreadable('One side of the "=" is empty.');
    const q = this.sum();
    if (this.peek()) throw new Unreadable(`I got stuck at "${this.peek().text}". Check the brackets and symbols.`);
    return q;
  }

  sum() {
    let left = this.product();
    while (this.isOp('+') || this.isOp('-')) {
      const op = this.take().text;
      const right = this.product();
      if (sameDim(left.dim, TEMPERATURE) !== sameDim(right.dim, TEMPERATURE) && (isShift(left) || isShift(right))) {
        left = { dim: TEMPERATURE, value: NaN };
        continue;
      }
      if (!sameDim(left.dim, right.dim)) {
        throw new UnitError('add',
          `You can only ${op === '+' ? 'add' : 'subtract'} like units. The first part is ${describe(left.dim)}, and the next part is ${describe(right.dim)}.`,
          missing(left.dim, right.dim, 'the first part', 'the next part'));
      }
      const mayBeTemperature = isPlain(left.dim) && (isKelvinShift(left) || isKelvinShift(right));
      left = { dim: left.dim, value: op === '+' ? left.value + right.value : left.value - right.value, mayBeTemperature };
    }
    return left;
  }

  startsFactor() {
    const t = this.peek();
    return !!t && (t.type !== 'op' || t.text === '(');
  }

  product() {
    let left = this.signed();
    for (;;) {
      if (this.isOp('*') || this.startsFactor()) {
        if (this.isOp('*')) this.take();
        const right = this.signed();
        left = { dim: addDim(left.dim, right.dim), value: left.value * right.value };
      } else if (this.isFraction()) {
        const top = this.peek(-1).text;
        this.take();
        const bottom = this.take();
        left = this.withUnit({ dim: left.dim, value: left.value / bottom.value }, `${top}/${bottom.text}`);
      } else if (this.isOp('/')) {
        this.take();
        const right = this.signed();
        left = { dim: subDim(left.dim, right.dim), value: left.value / right.value };
      } else return left;
    }
  }

  // 3/8 in means three eighths of an inch, not 3 divided by 8 inches.
  isFraction() {
    const looksRight = this.isOp('/') && this.peek(-1)?.type === 'num' && !this.isOp('^', -2)
      && this.peek(1)?.type === 'num' && !this.isOp('^', 2);
    if (!looksRight || !unitAfterNumber(this.peek(2)?.text ?? '')) return false;
    return FRACTION_BOTTOMS.includes(this.peek(1).text) !== this.flipFractions;
  }

  withSign(parse, otherwise) {
    if (!this.isOp('-') && !this.isOp('+')) return otherwise();
    const sign = this.take().text === '-' ? -1 : 1;
    const q = this.nested(parse);
    return { dim: q.dim, value: sign * q.value };
  }

  signed() { return this.withSign(() => this.signed(), () => this.raise(this.atom())); }

  // A bare number in an exponent never takes the unit after it: 10^11 Pa is (10^11) Pa.
  exponent() {
    return this.withSign(() => this.exponent(), () => (
      this.raise(this.peek()?.type === 'num' ? { dim: NONE, value: this.take().value } : this.atom())));
  }

  raise(base) {
    if (!this.isOp('^')) return base;
    this.take();
    const exponent = this.nested(() => this.exponent());
    if (!isPlain(exponent.dim)) {
      throw new UnitError('exponent', `An exponent has to be a plain number, but this one is ${describe(exponent.dim)}.`,
        'Look for something that should cancel the units in the exponent.');
    }
    if (!isPlain(base.dim) && !Number.isFinite(exponent.value)) throw new Unreadable("I can't work out the size of this exponent.");
    return { dim: isPlain(base.dim) ? NONE : scaleDim(base.dim, exponent.value), value: base.value ** exponent.value };
  }

  atom() {
    const t = this.peek();
    if (!t) throw new Unreadable('This line stops too early. Something is missing at the end.');
    if (this.isOp('(')) return this.bracket();
    if (t.type === 'num') return this.number();
    if (t.type === 'name') return this.name();
    throw new Unreadable(`I didn't expect "${t.text}" there.`);
  }

  bracket() {
    this.take();
    const q = this.nested(() => this.sum());
    if (!this.isOp(')')) throw new Unreadable('A bracket is opened but not closed.');
    this.take();
    return q;
  }

  name() {
    const before = this.peek(-1);
    const { text } = this.take();
    const unit = UNITS.get(text);
    if (this.vars.has(text)) {
      if (unit && before?.type === 'num') throw ambiguous(before.text, text);
      return this.vars.get(text);
    }
    if (isFunction(text)) return this.call(text);
    if (CONSTANTS.has(text)) return { dim: NONE, value: CONSTANTS.get(text) };
    if (unit && this.looksLikeUnit(text)) return { dim: unit.dim, value: unit.offset ? NaN : unit.size };
    throw new UnknownSymbol(text);
  }

  // One letter on its own (h, g, m) is more likely a forgotten symbol than a unit,
  // unless it follows a number, as in 10^3 m or 5/s.
  looksLikeUnit(text) {
    if ([...text].length > 1) return true;
    const before = this.peek(-2);
    if (this.isOp(')', -2)) return this.bracketHasOnlyNumbers();
    return before?.type === 'num' || (this.isOp('/', -2) && this.peek(-3)?.type === 'num');
  }

  // For (25 + 273.15) K, looks back through the bracket that just closed.
  bracketHasOnlyNumbers() {
    let open = 1;
    for (let i = -3; open > 0 && this.peek(i); i -= 1) {
      if (this.peek(i).type === 'name') return false;
      if (this.isOp(')', i)) open += 1;
      if (this.isOp('(', i)) open -= 1;
    }
    return open === 0;
  }

  call(name) {
    if (!this.isOp('(')) throw new Unreadable(`Put brackets after ${name}, like ${name}(x).`);
    const arg = this.bracket();
    if (KEEP_UNITS.has(name)) {
      const p = KEEP_UNITS.get(name);
      return { dim: scaleDim(arg.dim, p), value: name === 'abs' ? Math.abs(arg.value) : arg.value ** p };
    }
    if (!isPlain(arg.dim)) {
      throw new UnitError('function', `${name}( ) needs a plain number inside, but this is ${describe(arg.dim)}.`,
        'Look for something that should cancel the units inside the brackets.');
    }
    return { dim: NONE, value: PLAIN_FUNCTIONS.get(name)(arg.value) };
  }

  number() {
    const num = this.take();
    return this.withUnit({ dim: NONE, value: num.value }, num.text);
  }

  withUnit(number, text) {
    const next = this.peek();
    if (next?.type !== 'name' || !unitAfterNumber(next.text)) return number;
    if (!UNITS.has(next.text) && this.isNumberedSymbol(next.text)) return number;
    if (this.isSymbolUnderDivision(next)) {
      const symbol = this.vars.get(this.take().text);
      return { dim: addDim(number.dim, symbol.dim), value: number.value * symbol.value };
    }
    const sharedName = this.vars.has(next.text);
    const unit = this.unitGroup();
    if (sharedName && (this.startsFactor() || (this.isOp('*') && !this.numberFollows()))) throw ambiguous(text, next.text);
    return { dim: addDim(number.dim, unit.dim), value: number.value * unit.value };
  }

  // m2 is a symbol, not m^2, once it or a sibling such as m1 has been defined.
  isNumberedSymbol(text) {
    const sibling = new RegExp(`^${text.slice(0, -1)}\\d$`, 'u');
    return [...this.vars.keys()].some((name) => sibling.test(name));
  }

  // In v^2/2g and v^2/(2 g), g is the defined acceleration, not grams.
  isSymbolUnderDivision(name) {
    if (!this.vars.has(name.text) || !UNITS.has(name.text)) return false;
    if (this.isOp('/', -2)) return !name.spaced;
    return name.text === 'g' && this.isOp('(', -2) && (!name.spaced || this.isOp('/', -3));
  }

  // 12 V * 2 A is a line with the numbers put in, so V is the unit there.
  numberFollows() { return this.peek(1)?.type === 'num' || (this.isOp('(', 1) && this.peek(2)?.type === 'num'); }

  // Reads units written after a number, such as m/s^2 or J/(kg*K).
  unitGroup(inBracket = false) {
    let left = this.unitPower();
    for (;;) {
      const sideBySide = this.unitBeside(inBracket);
      if (!sideBySide && !((this.isOp('*') || this.isOp('/')) && this.unitFollows(inBracket))) return left;
      const op = sideBySide ? '*' : this.take().text;
      const right = this.isOp('(') ? this.unitBracket() : this.unitPower();
      left = op === '*'
        ? { dim: addDim(left.dim, right.dim), value: left.value * right.value }
        : { dim: subDim(left.dim, right.dim), value: left.value / right.value };
    }
  }

  // Units written with only a space between them: m s^-2, N m, or kg K inside brackets.
  unitBeside(inBracket) {
    const next = this.peek();
    if (next?.type !== 'name' || !UNITS.has(next.text) || (this.vars.has(next.text) && !inBracket)) return false;
    const negativePower = this.isOp('^', 1) && this.isOp('-', 2);
    const torque = next.text === 'm' && /^[kM]?N$/.test(this.peek(-1)?.text);
    return inBracket || negativePower || torque;
  }

  unitFollows(inBracket) {
    const op = this.peek();
    const next = this.peek(1);
    if (next?.type === 'name') {
      const loose = op.spaced || next.spaced;
      if (!unitAfterNumber(next.text)) return false;
      if (inBracket || !this.vars.has(next.text)) return true;
      const after = this.peek(2);
      const moreFactors = after && (after.type !== 'op' || '*('.includes(after.text));
      const isSymbol = this.isOp('*') && (moreFactors || ['g', 'h'].includes(next.text));
      return UNITS.has(next.text) && !loose && !isSymbol;
    }
    if (!this.isOp('(', 1)) return false;
    for (let i = 2; this.peek(i); i += 1) {
      const t = this.peek(i);
      if (t.type === 'op' && t.text === ')') return i > 2;
      if (t.type === 'op' && !'*/^-'.includes(t.text)) return false;
      if (t.type === 'name' && !unitAfterNumber(t.text)) return false;
      if (t.type === 'num' && !this.isOp('^', i - 1) && !this.isOp('-', i - 1)) return false;
    }
    return false;
  }

  unitBracket() {
    this.take();
    if (this.peek()?.type !== 'name') throw new Unreadable("I can't read the units in these brackets.");
    const q = this.unitGroup(true);
    if (!this.isOp(')')) throw new Unreadable("I can't read the units in these brackets.");
    this.take();
    return q;
  }

  unitPower() {
    const t = this.take();
    const unit = unitAfterNumber(t?.text ?? '');
    if (!unit) throw new Unreadable(`I don't know the unit "${t?.text ?? ''}".`);
    const value = unit.offset ? NaN : unit.size;
    if (!this.isOp('^')) return { dim: unit.dim, value };
    this.take();
    const sign = this.isOp('-') ? (this.take(), -1) : 1;
    const p = this.take();
    if (p?.type !== 'num') throw new Unreadable('A unit needs a number after "^", like m^2.');
    return { dim: scaleDim(unit.dim, sign * p.value), value: value ** (sign * p.value) };
  }
}

export function missing(a, b, nameA, nameB) {
  const extra = subDim(a, b);
  const positives = extra.filter((p) => p > 0).length;
  const negatives = extra.filter((p) => p < 0).length;
  const [dim, more, less] = negatives > positives ? [scaleDim(extra, -1), nameB, nameA] : [extra, nameA, nameB];
  return `Compared with ${less}, ${more} has an extra factor that is ${describe(dim)}. Was something left out, or multiplied where it should be divided?`;
}

export function evaluate(source, vars, flipFractions = false) {
  return new Parser(tokenize(source), vars, flipFractions).parseAll();
}

export function parseUnits(source) {
  const tokens = tokenize(source);
  if (tokens[0]?.type !== 'name') throw new Unreadable('Write units after the colon, like v : m/s.');
  const parser = new Parser(tokens, new Map());
  const q = parser.unitGroup();
  if (parser.peek()) throw new Unreadable('Write only units after the colon, like v : m/s.');
  return { dim: q.dim, value: NaN };
}
