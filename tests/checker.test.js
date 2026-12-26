import test from 'node:test';
import assert from 'node:assert/strict';
import { checkWork } from '../src/checker.js';

const statuses = (text) => checkWork(text).lines.map((l) => l.status);
const firstBad = (text) => checkWork(text).firstError;
const clean = (text) => {
  const r = checkWork(text);
  assert.equal(r.firstError, null, JSON.stringify(r.firstError));
  assert.ok(r.lines.every((l) => ['ok', 'blank'].includes(l.status)), JSON.stringify(r.lines));
};

test('accepts correct worked examples', () => {
  clean('m = 12 kg\na = 3 m/s^2\nF = m*a\nF = 36 N');
  clean('F = 500 N\nd = 20 mm\nA = pi*d^2/4\nP = F/A\nP = 1.59 MPa');
  clean('m = 2 kg\nv = 3 m/s\nKE = 0.5*m*v^2 = 9 J');
  clean('V = 12 V\nR = 4 ohm\nI = V/R = 3 A\nP = V*I = 36 W');
  clean('m = 0.5 kg\nc = 4186 J/(kg*K)\ndT = 20 K\nQ = m*c*dT = 41.86 kJ');
  clean('g = 9.81 m/s²\nh = 2 m\nv = sqrt(2*g*h) = 6.26 m/s');
});

test('flags the first line where the two sides disagree', () => {
  const e = firstBad('F = 500 N\nA = 2 m^2\nP = 10 Pa\nP = F*A\nP = 3 kg');
  assert.equal(e.line, 4);
  assert.equal(e.kind, 'mismatch');
  assert.match(e.message, /pressure/);
});

test('lines after the first mistake are left for later', () => {
  assert.deepEqual(statuses('x = 3 m\nx = 4 s\ny = 2 m'), ['ok', 'error', 'later']);
});

test('flags adding unlike units', () => {
  const e = firstBad('v = 3 m/s\nt = 2 s\nd = v + t');
  assert.equal(e.line, 3);
  assert.equal(e.kind, 'add');
});

test('flags units inside sin, exp and in exponents', () => {
  assert.equal(firstBad('x = 3 m\ny = sin(x)').kind, 'function');
  assert.equal(firstBad('t = 3 s\ny = exp(t)').kind, 'function');
  assert.equal(firstBad('t = 3 s\ny = 2^t').kind, 'exponent');
  clean('w = 4 rad/s\nt = 2 s\ny = sin(w*t)');
});

test('spots a likely missed conversion when units match but size does not', () => {
  const e = firstBad('L = 50 mm\nA = L^2\nA = 2500 m^2');
  assert.equal(e.line, 3);
  assert.equal(e.kind, 'conversion');
});

test('plain arithmetic slips are a note, not a unit error', () => {
  const r = checkWork('m = 2 kg\na = 3 m/s^2\nF = m*a = 7 N');
  assert.equal(r.firstError, null);
  assert.equal(r.lines[2].status, 'note');
});

test('a value rounded the normal way is accepted', () => {
  clean('d = 1 m\nt = 3 s\nv = d/t = 0.33 m/s');
});

test('zero does not crash the size check', () => {
  assert.equal(checkWork('x = 0 m\nx = 0 m').lines[1].status, 'ok');
  assert.equal(checkWork('x = 0 m\ny = 5 m\ny = x').lines[2].status, 'note');
});

test('unknown symbols are reported, not guessed', () => {
  const r = checkWork('F = m1*a1');
  assert.equal(r.lines[0].status, 'unknown');
  assert.match(r.lines[0].message, /m1/);
  assert.equal(r.firstError, null);
});

test('a forgotten one-letter symbol is not silently read as a unit', () => {
  const r = checkWork('W = 5 N\nE = W*h');
  assert.equal(r.lines[1].status, 'unknown');
  assert.match(r.lines[1].message, /"h"/);
  assert.equal(checkWork('F = m*a').lines[0].status, 'unknown');
});

test('a symbol can be declared with only its units', () => {
  clean('v : m/s\nt = 2 s\nd = v*t\nd = 4 m');
  assert.equal(firstBad('v : m/s\nv = 3 kg').kind, 'mismatch');
  assert.equal(firstBad('v : m/s\nv = 3 m/s\nv = 3 km/s').kind, 'conversion');
});

test('m as mass and m as metres are kept apart', () => {
  clean('m = 2 kg\nh = 3 m\ng = 9.81 m/s^2\nE = m*g*h = 58.9 J');
  clean('s = 10 m\na = 3 m/s^2\nv = sqrt(2*a*s)\nv = 7.75 m/s');
  const e = firstBad('m = 2 kg\nv = 3 m/s\nE = 0.5 m v^2');
  assert.equal(e.kind, 'ambiguous');
  assert.match(e.message, /0\.5\*m/);
  assert.equal(firstBad('m = 2 kg\nv = 3 m/s\nE = 0.5 m*v^2').kind, 'ambiguous');
  assert.equal(firstBad('m = 2 kg\nd = 10^3 m').kind, 'ambiguous');
  clean('m = 2 kg\nF = 5 N\nT = (3 m)*F = 15 J');
});

test('spaced division by a variable that shares a unit name uses the variable', () => {
  clean('m = 2 kg\nF = 10 N\na = F / m\na = 5 m/s^2');
  clean('m = 2 kg\na = 10 N / m\na = 5 m/s^2');
});

test('US customary units', () => {
  clean('F = 100 lbf\nA = 2 in^2\ns = F/A = 50 psi');
  clean('L = 3 ft\nL = 36 in');
});

test('temperature units check, without false size alarms', () => {
  clean('T1 = 20 degC\nT2 = 80 degC\ndT = T2 - T1 = 60 K');
  clean('dT = 60 °C\ndT = 60 K');
});

test('comments, headings and blank lines are skipped', () => {
  assert.deepEqual(statuses('# Problem 1\n\nx = 3 m // given\nTherefore the answer'), ['blank', 'blank', 'ok', 'skipped']);
});

test('broken math gives a readable message and does not throw', () => {
  for (const bad of ['x = 3 +', 'x = (3 m', 'x = ', '= 3', 'x = 3 $ 4', 'x = )', 'x : 7', 'x = sin', 'x : m m', 'x = 2^']) {
    const r = checkWork(bad);
    assert.equal(r.lines.length, 1, bad);
    assert.ok(['unreadable', 'skipped', 'unknown'].includes(r.lines[0].status), `${bad} -> ${r.lines[0].status}`);
    assert.ok(r.lines[0].message.length > 5);
  }
});

test('deeply nested input is refused, not crashed on', () => {
  assert.equal(checkWork('x = ' + '('.repeat(20000)).lines[0].status, 'unreadable');
  assert.equal(checkWork('x = ' + '-'.repeat(20000) + '1').lines[0].status, 'unreadable');
});

test('names like constructor are ordinary symbols', () => {
  assert.equal(checkWork('x = constructor').lines[0].status, 'unknown');
  clean('toString = 3 m\ntoString = 3 m');
});

test('hint names what is missing without giving the corrected line', () => {
  const e = firstBad('F = 500 N\nA = 2 m^2\nP = 10 Pa\nP = F');
  assert.match(e.hint, /area/);
  assert.doesNotMatch(e.hint, /F\/A/);
});

test('powers: roots, negatives and right-to-left order', () => {
  clean('A = 9 m^2\nL = A^0.5 = 3 m\nL = sqrt(A)');
  clean('T = 0.5 s\nf = T^-1 = 2 Hz\nf = 2/s');
  clean('x = 2^3^2 = 512');
  clean('x = -2^2 = -4');
});

test('large numbers with commas and scientific notation', () => {
  clean('E = 200 GPa\nE = 200,000 MPa\nE = 2e11 Pa\nE = 2 × 10^11 Pa');
});

test('fractions with a unit are read as a fraction of that unit', () => {
  clean('d = 1/4 in\nd = 0.25 in');
  clean('b = 3/8 in\nA = b^2 = 0.1406 in^2');
  assert.equal(firstBad('m = 2 kg\nv = 3 m/s\nE = 1/2 m v^2').kind, 'ambiguous');
  clean('m = 2 kg\nv = 3 m/s\nE = 1/2*m*v^2 = 9 J');
  clean('m = 2 kg\nv = 3 m/s\nE = ½*m*v^2 = 9 J');
});

test('temperature scale shifts are accepted', () => {
  clean('Tc = 25 degC\nTk = Tc + 273.15\nTk = 298.15 K');
  clean('Tf = 77 degF\nTc = (Tf - 32)*5/9\nTc = 25 degC');
  clean('Tc = 25 degC\nTf = 9/5*Tc + 32');
  clean('T = 25 + 273 = 298 K');
  clean('Tk = 25 + 273.15\nTk = 298.15 K\nTk = (25 + 273.15) K');
  assert.equal(firstBad('T = 300 K\nx = T + 5').kind, 'add');
  assert.equal(firstBad('L = 3 m\nx = L + 32').kind, 'add');
});

test('putting the numbers in works when a symbol is also a unit letter', () => {
  clean('V = 12 V\nI = 2 A\nP = V*I = 12 V * 2 A = 24 W');
  clean('m = 2 kg\ng = 9.81 m/s^2\nh = 3 m\nE = m*g*h = 2 kg * 9.81 m/s^2 * 3 m = 58.86 J');
  clean('m = 2 kg\ng = 9.81 m/s^2\nh = 3 m\nE = 2 kg*g*h\nE = 58.86 J');
  clean('m = 2 kg\nT = 20 N*m\nT = 20 J');
});

test('lb is a force, lbm is a mass, and a mix-up is explained', () => {
  clean('W = 200 lb\nA = 4 in^2\np = W/A\np = 50 psi');
  clean('W = 150 lb\ng = 32.2 ft/s^2\nm = W/g\nm = 4.66 slug');
  clean('m = 5 lbm\nm = 2.268 kg');
  assert.match(firstBad('m = 5 lb\nm = 2.268 kg').message, /write lbm/);
});

test('symbols can be reused', () => {
  clean('# Problem 1\nP = 100 kPa\n# Problem 2\nP = 50 W');
  clean('P = 100 kPa\n---\nP = 50 W'.replace('---', '---\n'));
  clean('m = 2 kg\nm = 5 kg\ng = 10 m/s^2\nW = m*g = 50 N');
  clean('x = 1 m\nx = x + 1 m\nx = 2 m');
  assert.equal(firstBad('P = 5 kPa\nP = 5 Pa').kind, 'conversion');
  assert.equal(firstBad('m = 2 kg\nm = 5 s').kind, 'mismatch');
});

test('turns, rpm, Hz and radians never give a hard error', () => {
  for (const work of ['n = 3000 rpm\nn = 50 Hz', 'N = 300 rpm\nomega = 2*pi*N/60\nomega = 31.42 rad/s']) {
    const r = checkWork(work);
    assert.equal(r.firstError, null);
    assert.match(r.lines.at(-1).message, /turns and radians/);
  }
  clean('N = 300 rpm\nomega = 31.42 rad/s\nomega = N');
});

test('common ways of writing units are understood', () => {
  clean('T = 20 N-m\nT = 20 Nm\nT = 20 N m');
  clean('M = 600 lb-ft\nM = 600 ft-lb');
  clean('c = 4.18 kJ/kg-K\nc = 4180 J/(kg K)');
  clean('g = 9.81 m s^-2\ng = 9.81 m/s2');
  clean('V = 2 m3\nV = 2000 L');
  clean('p = 760 mmHg\np = 1 atm');
  clean('mu = 1 cP\nmu = 1 mPa*s');
  clean('a = 30°\ny = sin(a) = 0.5');
  clean('eta = 85%\neta = 0.85');
});

test('symbols with numbers in them are not read as powers of units', () => {
  clean('m2 = 3 kg\nm3 = 4 kg\nM = m2 + m3 = 7 kg');
  assert.equal(checkWork('F = m3*a').lines[0].status, 'unknown');
});

test('an inch and metre mix-up counts as a conversion slip', () => {
  assert.equal(firstBad('x = 2 in\nx = 2 m').kind, 'conversion');
});

test('one over a quantity is not mistaken for a fraction', () => {
  clean('T = 0.02 s\nf = 1/T = 1/0.02 s = 50 Hz');
  clean('T = 2 s\nf = 1/T = 1/2 s = 0.5 Hz');
  clean('L = 4 m\nk = 1/L = 1/4 m = 0.25 1/m');
  clean('t = 10 s\nr = 5/t = 5/10 s = 0.5 1/s');
  clean('f = 1/0.02 s\nf = 50 Hz');
  assert.equal(firstBad('T = 2 s\nf = 1/T = 1/2 m').kind, 'mismatch');
});

test('velocity head: v^2/2g uses the defined g, not grams', () => {
  for (const line of ['h = v^2/2g', 'h = v^2/(2g)', 'h = v^2/(2 g)', 'h = v^2/(2*g)']) {
    clean('v = 5 m/s\ng = 9.81 m/s^2\n' + line + '\nh = 1.274 m');
  }
});

test('an undefined m2 is not read as an area when m1 is a symbol', () => {
  assert.equal(checkWork('m1 = 2 kg\na = 3 m/s^2\nF = 2 m2*a').lines[2].status, 'unknown');
  assert.equal(checkWork('V1 = 2 V\nx = 3 V2').lines[1].status, 'unknown');
});

test('a computed answer that is restated differently gets a note', () => {
  assert.equal(checkWork('m = 2 kg\na = 3 m/s^2\nF = m*a = 6 N\nF = 7 N').lines[3].status, 'note');
});

test('mixed numbers', () => {
  clean('d = 3½ in\nd = 3 1/2 in\nd = 0.0889 m');
  clean('L = 2 1/4 m\nL = 2.25 m');
});

test('a dash after a symbol is still a minus sign', () => {
  assert.equal(firstBad('m = 2 kg\nK = 5 N/m\nF = 10 N\nx = F/m-K').kind, 'add');
  clean('h = 25 W/m^2-K\nh = 25 W/(m^2*K)');
});

test('a middle step written without units is skipped and said so', () => {
  const work = 'm = 2 kg\ng = 9.81 m/s^2\nh = 3 m\nE = m*g*h = 2*9.81*3 = 58.86 J';
  clean(work);
  assert.match(checkWork(work).lines[3].message, /skipped the step/);
  clean('V = 120 V\nR = 24 ohm\nI = V/R = 120/24 = 5 A');
  assert.equal(firstBad('V = 120 V\nR = 24 ohm\nI = V/R = 120/24 = 5 V').kind, 'mismatch');
  assert.equal(firstBad('m = 2 kg\na = 3 m/s^2\nF = m*a = 6').kind, 'mismatch');
});
