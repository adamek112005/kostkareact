import test from 'node:test';
import assert from 'node:assert/strict';
import { reconstructionCopyText } from './reconstructionCopy.js';

test('copy options keep scramble and reconstructed moves separate', () => {
  assert.deepEqual(reconstructionCopyText(" R U2 ", ['x'], [{ label: "R'" }, { label: 'M2' }]), {
    scramble: 'R U2', moves: "x R' M2", all: "Scramble: R U2\nMoves: x R' M2",
  });
});

test('copy options tolerate missing moves or scramble', () => {
  assert.deepEqual(reconstructionCopyText(' R ', ['x'], []), { scramble: 'R', moves: '', all: 'Scramble: R' });
  assert.deepEqual(reconstructionCopyText(null, [], [{ label: 'U2' }]), { scramble: '', moves: 'U2', all: 'Moves: U2' });
});
