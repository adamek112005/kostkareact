import test from 'node:test';
import assert from 'node:assert/strict';
import { VERIFY_ENGINE as verifier } from './diagrams.js';
import { caseNotation, libraryCases } from './libraryCases.js';
import { OLL_CASES, PLL_CASES, F2L_CASES } from './algorithms.js';
import { RECOMMENDED_ALGORITHMS, F2L_CASE_SETUPS, ADVANCED_F2L_CASES } from './recommendedAlgorithms.js';
import { SPEEDCUBEDB_CASES } from './speedcubedbCases.js';
import { SOLVED_FACELETS as solved, applyCubeRotation, applyFaceletMove, classifyF2lPair,
  OLL_SIG, PLL_SIG, canonOll, ollDigits, canonPll, pllPerm } from './cubeEngine.js';
import { matchRecordedAlgorithm } from './reconstructionCatalog.js';
import { remapMoveByRotations } from './reconstructionOrientation.js';
import { algorithmKey } from './algorithmUsage.js';
import { buildEditedTimeline } from './reconstructionEdits.js';

const inverse = alg => verifier.parseAlg(alg).reverse().map(({ sym, q }) => sym + ['', "'", '2', ''][q]).join(' ');
const normalized = alg => verifier.parseAlg(alg).map(({ sym, q }) => sym + ['', '', '2', "'"][q]).join(' ');
const run = (state, alg) => normalized(alg).split(' ').reduce((s, m) =>
  'xyz'.includes(m[0]) ? applyCubeRotation(s, m) : applyFaceletMove(s, m), state);

function recenter(state) {
  for (const tilt of ['', 'x', 'x2', "x'", 'z', "z'"]) {
    for (const spin of ['', 'y', 'y2', "y'"]) {
      const oriented = applyCubeRotation(applyCubeRotation(state, tilt), spin);
      if ([4, 13, 22].every(i => oriented[i] === solved[i])) return oriented;
    }
  }
  assert.fail('Invalid centers');
}

// Convert notation to sensor coordinates without explicit whole-cube rotations.
function recorded(alg) {
  const frame = [], moves = [];
  for (const m of normalized(alg).split(' ')) {
    if ('xyz'.includes(m[0])) frame.unshift(inverse(m));
    else moves.push({ m: remapMoveByRotations(m, frame), t: moves.length * 100 });
  }
  return moves;
}

const pair = [29,26,15,23,12], cross = [28,25,30,43,32,16,34,52];
const otherSlots = [[27,44,24,21,41], [33,53,42,39,50], [35,17,51,14,48]];
const intact = (state, indices) => indices.every(i => state[i] === solved[i]);

for (const [set, cases, count] of [['OLL', OLL_CASES, 57], ['PLL', PLL_CASES, 21],
  ['F2L', F2L_CASES, 41], ['Advanced', ADVANCED_F2L_CASES, 126], ['SCDB', SPEEDCUBEDB_CASES, 54]]) {
  test(set + ' — all catalog entries preserve solved pieces and match the case', () => {
    assert.equal(cases.length, count);
    assert.equal(new Set(cases.map(item => item.id)).size, count);
    const lastLayer = set === 'OLL' || set === 'PLL';
    for (const item of cases) {
      const setup = lastLayer ? inverse(item.algs[0]) : item.setup || F2L_CASE_SETUPS[item.id];
      const before = run(solved, setup);
      if (set === 'F2L') assert.equal(classifyF2lPair(before, 'D', ['F','R']), item.id);
      const protectedSlots = otherSlots.filter(slot => lastLayer || set === 'F2L' || intact(before, slot));
      const lists = [item.algs];
      if (lastLayer) {
        const displayed = libraryCases[set].find(entry => entry.id === item.id).algs;
        assert.ok(displayed.length > 5 && displayed.length <= 15);
        assert.deepEqual(displayed.slice(0, 5), RECOMMENDED_ALGORITHMS[set][item.id].map(entry => entry.alg));
        const oriented = displayed.map(caseNotation);
        for (const [index, alg] of oriented.entries()) {
          assert.doesNotMatch(alg, /^(?:y|U[2']? [Uy](?:[2']? |$))/);
          assert.equal(algorithmKey(alg, set), algorithmKey(displayed[index], set));
        }
        lists.push(displayed, oriented);
      } else if (RECOMMENDED_ALGORITHMS[set]) lists.push(RECOMMENDED_ALGORITHMS[set][item.id].map(entry => entry.alg));
      for (const list of lists) {
        assert.ok(list.length);
        const seen = new Set();
        for (const alg of list) {
          const label = set + ' ' + item.id + ' — ' + alg;
          assert.ok(verifier.parseAlg(alg), label);
          assert.ok(!seen.has(normalized(alg)), label);
          seen.add(normalized(alg));
          const end = recenter(run(before, alg));
          assert.equal(end, verifier.applyInverseAndRecenter(verifier.parseAlg(inverse(setup + ' ' + alg))), label);
          assert.ok(intact(end, [...cross, ...pair, ...protectedSlots.flat()]), label);
          if (!lastLayer) continue;
          assert.ok(end.startsWith('UUUUUUUUU'), label);
          if (set === 'PLL') assert.equal(canonPll(pllPerm(end, 'U')), '01234567', label);
          const initial = verifier.applyInverseAndRecenter(verifier.parseAlg(alg));
          const id = set === 'OLL' ? OLL_SIG[canonOll(ollDigits(initial,'U'))] : PLL_SIG[canonPll(pllPerm(initial,'U'))];
          assert.equal(String(id), String(item.id), label);
          const moves = recorded(alg);
          assert.ok(matchRecordedAlgorithm([{m:'U2'}, ...moves, {m:"U'"}], alg, { ignoreBoundaryU:true }).length, label);
          assert.equal(algorithmKey(alg, set), algorithmKey(moves.map(move => move.m).join(' '), set), label);
        }
      }
    }
  });
}

test('setup yaw and AUF combine without touching internal rotations or wide turns', () => {
  for (const [prefix, expected] of [['y ', 'U '], ["U y' ", ''], ['U y ', 'U2 '], ["y2 U ", "U' "], ["U' y2 U' ", '']]) {
    const body = "R U y' F' Uw";
    assert.equal(caseNotation(prefix + body), expected + body);
  }
  assert.equal(caseNotation("Uw R U'"), "Uw R U'");
});

test('Triple turns and inverse half turns agree in both parsers', () => {
  for (const sym of 'URFDLBMESurfdlbxyz') {
    const apply = 'xyz'.includes(sym) ? applyCubeRotation : applyFaceletMove;
    for (const [suffix, canonical] of [['3', "'"], ["3'", ''], ["2'", '2']]) {
      assert.equal(normalized(sym + suffix), sym + canonical);
      assert.equal(apply(solved, sym + suffix), apply(solved, sym + canonical), sym + suffix);
    }
  }
});

test('Hidden slice rotations preserve all 54 stickers through the next turns', () => {
  const state = Array.from({length:54}, (_, i) => String.fromCharCode(256 + i)).join('');
  for (const [pair, slice, rotation] of [
    ["R L'",'M',"x'"], ["R' L","M'",'x'], ['R2 L2','M2','x2'],
    ["U D'",'E',"y'"], ["U' D","E'",'y'], ['U2 D2','E2','y2'],
    ["F' B",'S','z'], ["F B'","S'","z'"], ['F2 B2','S2','z2'],
  ]) {
    const alg = pair + " R U F'";
    const moves = alg.split(' ').map((m,i) => ({m,t:i < 2 ? i : 100*i}));
    const data = { states:[state], moves, stages:[{kind:'pll',start:0,end:moves.length}] };
    const {steps} = buildEditedTimeline(data, null, {}, true);
    assert.equal(steps.length, 4, pair);
    assert.equal(steps[0].label, slice);
    assert.equal(steps.at(-1).after, applyCubeRotation(run(state, alg), rotation), pair);
  }
});
