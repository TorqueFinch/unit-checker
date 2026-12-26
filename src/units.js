// Every unit is a size plus seven powers: metre, kilogram, second, ampere, kelvin, mole, candela.
export const BASE = ['m', 'kg', 's', 'A', 'K', 'mol', 'cd'];
export const NONE = Object.freeze([0, 0, 0, 0, 0, 0, 0]);

const EPS = 1e-9;
export const sameDim = (a, b) => a.every((p, i) => Math.abs(p - b[i]) < EPS);
export const isPlain = (d) => sameDim(d, NONE);
export const addDim = (a, b) => a.map((p, i) => p + b[i]);
export const subDim = (a, b) => a.map((p, i) => p - b[i]);
export const scaleDim = (a, n) => a.map((p) => p * n);

const L = [1, 0, 0, 0, 0, 0, 0];
const M = [0, 1, 0, 0, 0, 0, 0];
const T = [0, 0, 1, 0, 0, 0, 0];
const FORCE = [1, 1, -2, 0, 0, 0, 0];
const ENERGY = [2, 1, -2, 0, 0, 0, 0];
const POWER = [2, 1, -3, 0, 0, 0, 0];
const PRESSURE = [-1, 1, -2, 0, 0, 0, 0];
const VOLT = [2, 1, -3, -1, 0, 0, 0];
const OHM = [2, 1, -3, -2, 0, 0, 0];
const TEMP = [0, 0, 0, 0, 1, 0, 0];

const PREFIX = { G: 1e9, M: 1e6, k: 1e3, h: 100, d: 0.1, c: 1e-2, m: 1e-3, µ: 1e-6, u: 1e-6, n: 1e-9, p: 1e-12 };

// name: [size in base units, powers, allowed prefixes]
const PREFIXED = {
  m: [1, L, 'kdcmµun'], g: [1e-3, M, 'Mkmµu'], s: [1, T, 'mµun'],
  A: [1, [0, 0, 0, 1, 0, 0, 0], 'kmµunp'], mol: [1, [0, 0, 0, 0, 0, 1, 0], 'km'],
  N: [1, FORCE, 'kMmµu'], J: [1, ENERGY, 'kMGmµu'], W: [1, POWER, 'kMGmµu'], Pa: [1, PRESSURE, 'kMGmh'],
  Nm: [1, ENERGY, 'kM'], Wh: [3600, ENERGY, 'kM'],
  V: [1, VOLT, 'kmµu'], ohm: [1, OHM, 'kMGm'], Ω: [1, OHM, 'kMGm'],
  Hz: [1, [0, 0, -1, 0, 0, 0, 0], 'kMGm'], C: [1, [0, 0, 1, 1, 0, 0, 0], 'mµun'],
  F: [1, [-2, -1, 4, 2, 0, 0, 0], 'mµunp'], H: [1, [2, 1, -2, -2, 0, 0, 0], 'mµu'],
  T: [1, [0, 1, -2, -1, 0, 0, 0], 'm'], Wb: [1, [2, 1, -2, -1, 0, 0, 0], ''],
  L: [1e-3, scaleDim(L, 3), 'mdµu'], eV: [1.602176634e-19, ENERGY, 'kM'], bar: [1e5, PRESSURE, 'm'],
};

const LBF = 4.4482216152605;
const PLAIN_UNITS = {
  K: [1, TEMP], cd: [1, [0, 0, 0, 0, 0, 0, 1]],
  sec: [1, T], min: [60, T], h: [3600, T], hr: [3600, T], hrs: [3600, T], day: [86400, T],
  rad: [1, NONE], deg: [Math.PI / 180, NONE], rev: [2 * Math.PI, NONE],
  rpm: [(2 * Math.PI) / 60, [0, 0, -1, 0, 0, 0, 0]],
  in: [0.0254, L], ft: [0.3048, L], yd: [0.9144, L], mi: [1609.344, L], mph: [0.44704, [1, 0, -1, 0, 0, 0, 0]], kph: [1 / 3.6, [1, 0, -1, 0, 0, 0, 0]],
  gal: [0.003785411784, scaleDim(L, 3)], cP: [1e-3, [-1, 1, -1, 0, 0, 0, 0]], ohms: [1, OHM],
  lbm: [0.45359237, M], slug: [14.593902937, M], tonne: [1000, M],
  lb: [LBF, FORCE], // US statics and dynamics use lb for force; lbm is the mass
  lbf: [LBF, FORCE], kip: [1000 * LBF, FORCE], psi: [LBF / 0.0254 ** 2, PRESSURE], ksi: [(1000 * LBF) / 0.0254 ** 2, PRESSURE],
  atm: [101325, PRESSURE], mmHg: [133.322387415, PRESSURE], cal: [4.184, ENERGY], kcal: [4184, ENERGY], BTU: [1055.05585262, ENERGY], Btu: [1055.05585262, ENERGY],
  hp: [745.69987158, POWER], degR: [5 / 9, TEMP], '°R': [5 / 9, TEMP],
};
// These scales start at a different zero, so only their units are checked, never their size.
const OFFSET_TEMPS = { degC: 1, '°C': 1, degF: 5 / 9, '°F': 5 / 9 };

function buildUnits() {
  const prefixed = Object.entries(PREFIXED).flatMap(([name, [size, dim, prefixes]]) => [
    [name, { size, dim, offset: false }],
    ...[...prefixes].map((p) => [p + name, { size: size * PREFIX[p], dim, offset: false }]),
  ]);
  const plain = Object.entries(PLAIN_UNITS).map(([name, [size, dim]]) => [name, { size, dim, offset: false }]);
  const temps = Object.entries(OFFSET_TEMPS).map(([name, size]) => [name, { size, dim: TEMP, offset: true }]);
  return new Map([...prefixed, ...plain, ...temps]);
}
export const UNITS = buildUnits();

// After a number, m3 usually means m^3. Only lengths and seconds are written this way.
export function unitAfterNumber(text) {
  if (UNITS.has(text)) return UNITS.get(text);
  const [, name, digit] = /^(k?m|[cdm]m|in|ft|yd|mi|s)([234])$/u.exec(text) ?? [];
  const unit = UNITS.get(name);
  return unit && !unit.offset ? { size: unit.size ** Number(digit), dim: scaleDim(unit.dim, Number(digit)), offset: false } : undefined;
}
export const TEMPERATURE = TEMP;

const NAMES = [
  ['a plain number', NONE], ['a length', L], ['an area', scaleDim(L, 2)], ['a volume', scaleDim(L, 3)],
  ['a mass', M], ['a time', T], ['a speed', [1, 0, -1, 0, 0, 0, 0]], ['an acceleration', [1, 0, -2, 0, 0, 0, 0]],
  ['a rate (per second)', [0, 0, -1, 0, 0, 0, 0]], ['a force', FORCE], ['an energy or torque', ENERGY], ['a power', POWER],
  ['a pressure or stress', PRESSURE], ['a density', [-3, 1, 0, 0, 0, 0, 0]], ['a momentum', [1, 1, -1, 0, 0, 0, 0]],
  ['a current', [0, 0, 0, 1, 0, 0, 0]], ['a voltage', VOLT], ['a resistance', OHM], ['an electric charge', [0, 0, 1, 1, 0, 0, 0]],
  ['a temperature', TEMP], ['a volume flow rate', [3, 0, -1, 0, 0, 0, 0]], ['a mass flow rate', [0, 1, -1, 0, 0, 0, 0]],
  ['a spring stiffness', [0, 1, -2, 0, 0, 0, 0]], ['a specific heat', [2, 0, -2, 0, -1, 0, 0]], ['an amount (moles)', [0, 0, 0, 0, 0, 1, 0]],
];
export const nameOf = (dim) => NAMES.find(([, d]) => sameDim(d, dim))?.[0] ?? null;

const SUPER = { '-': '⁻', '.': '·', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const power = (p) => (p === 1 ? '' : [...String(Number(p.toFixed(2)))].map((c) => SUPER[c]).join(''));

export function showDim(dim) {
  const part = (sign) => BASE.map((b, i) => (dim[i] * sign > EPS ? b + power(Math.abs(dim[i])) : '')).filter(Boolean);
  const top = part(1);
  const bottom = part(-1);
  if (!top.length && !bottom.length) return 'no units';
  if (!bottom.length) return top.join('·');
  return `${top.join('·') || '1'}/${bottom.length > 1 ? `(${bottom.join('·')})` : bottom[0]}`;
}

export function describe(dim) {
  if (isPlain(dim)) return 'a plain number (no units)';
  const name = nameOf(dim);
  return name ? `${name} (${showDim(dim)})` : `in ${showDim(dim)}`;
}
