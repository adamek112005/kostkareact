import test from 'node:test';
import assert from 'node:assert/strict';
import { PLL_CASES } from './algorithms.js';
import { buildVisualCubeUrl, VERIFY_ENGINE } from './diagrams.js';

const ring = [[0, 36, 47], [1, 46], [2, 45, 11], [5, 10], [8, 9, 20], [7, 19], [6, 18, 38], [3, 37]];
const visualCubePositions = [0, 1, 2, 5, 8, 7, 6, 3];
const faces = 'URFDLB';
const home = ring.map(cubie => cubie.slice(1).map(index => faces[Math.floor(index / 9)]).sort().join(''));

test('PLL arrows match the pieces in the existing VisualCube image up to final U alignment', () => {
  for (const id of ['Y', 'Ra', 'Ja', 'Jb', 'F', 'Aa', 'Ab']) {
    const alg = PLL_CASES.find(item => item.id === id).algs[0];
    const state = VERIFY_ENGINE.applyInverseAndRecenter(VERIFY_ENGINE.parseAlg(alg));
    assert.ok(state, `Unable to build PLL ${id}`);
    const permutation = ring.map(cubie => home.indexOf(cubie.slice(1).map(index => state[index]).sort().join('')));
    assert.ok(permutation.every(index => index >= 0), `Invalid pieces for PLL ${id}`);
    const choices = [0, 2, 4, 6].map(offset => permutation.map(index => (index + offset) % 8));
    const moved = choice => choice.filter((index, i) => index !== i).length;
    const aligned = choices.reduce((best, choice) => moved(choice) < moved(best) ? choice : best);
    const expected = aligned.flatMap((to, from) => to === from ? [] : [`U${visualCubePositions[from]}U${visualCubePositions[to]}`]);
    const url = new URL(buildVisualCubeUrl('PLL', alg, 90, id));
    assert.deepEqual(url.searchParams.get('arw').split(','), expected, `PLL ${id}`);
    assert.equal(url.searchParams.get('case'), alg, `PLL ${id} image changed`);
    assert.equal(url.searchParams.get('stage'), 'pll');
    assert.equal(url.searchParams.get('view'), 'plan');
  }
});

test('E, G and unrelated diagrams retain their existing settings', () => {
  const e = new URL(buildVisualCubeUrl('PLL', 'R U', 90, 'E'));
  assert.equal(e.searchParams.get('arw'), 'U0U6,U6U0,U2U8,U8U2');
  assert.equal(e.searchParams.get('ac'), 'grey');
  const ga = new URL(buildVisualCubeUrl('PLL', 'R U', 90, 'Ga'));
  assert.equal(ga.searchParams.has('arw'), false);
  const t = new URL(buildVisualCubeUrl('PLL', 'R U', 90, 'T'));
  assert.equal(t.searchParams.get('arw'), 'U2U8,U5U3,U8U2,U3U5');
  const oll = new URL(buildVisualCubeUrl('OLL', 'R U', 90, 1));
  assert.equal(oll.searchParams.get('stage'), 'oll');
  assert.equal(oll.searchParams.has('arw'), false);
});
