import test from 'node:test';
import assert from 'node:assert/strict';
import { checkWork } from '../src/checker.js';
import { EXAMPLES } from '../src/examples.js';

const EXPECTED = [
  { line: 5, kind: 'mismatch' },
  { line: 6, kind: 'conversion' },
  { line: 5, kind: 'add' },
  null,
];

test('each example on the page behaves the way its label says', () => {
  assert.equal(EXAMPLES.length, EXPECTED.length);
  EXAMPLES.forEach(({ name, text }, i) => {
    const { firstError } = checkWork(text);
    assert.equal(firstError !== null, name.includes('(mistake)'), name);
    if (EXPECTED[i]) assert.deepEqual({ line: firstError.line, kind: firstError.kind }, EXPECTED[i], name);
  });
});
