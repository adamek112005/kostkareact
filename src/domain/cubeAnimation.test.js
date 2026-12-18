import test from 'node:test';
import assert from 'node:assert/strict';
import { combineLiveTurns, planTurn, replayEvent, turnFrames } from './cubeAnimation.js';
import { applyCubeRotation, applyFaceletMove } from './cubeEngine.js';
import { launchReplay } from './launchReplay.js';

// Independently project CSS rotations back onto a cube with 54 distinct labels.
const labels = Array.from({ length: 54 }, (_, i) => String.fromCharCode(65 + i)).join('');
const stickers = [...labels].map((_, i) => {
  const x = i % 3 - 1, y = 1 - Math.floor(i % 9 / 3);
  return [[x,2,-y],[2,y,-x],[x,y,2],[x,-2,y],[-2,y,x],[-x,y,-2]][Math.floor(i / 9)];
});
function rendered(plan) {
  const output = [];
  stickers.forEach((point,i) => {
    const angle = plan.angles[Math.sign(point[plan.index]) + 1] * Math.PI / 180;
    const c = Math.round(Math.cos(angle)), s = Math.round(Math.sin(angle));
    const [x,y,z] = point;
    const end = { X: [x,y*c+z*s,z*c-y*s], Y: [x*c+z*s,y,z*c-x*s], Z: [x*c+y*s,y*c-x*s,z] }[plan.axis];
    output[stickers.findIndex(p => String(p) === String(end))] = labels[i];
  });
  return output.join('');
}
test('every animated layer and direction lands on the exact engine permutation', () => {
  for (const face of [...'URFDLBMESurfdlb', 'Rw', 'Fw']) for (const modifier of ['', "'", '2', '3', "3'", '4']) {
    const move = face + modifier;
    assert.equal(rendered(planTurn({ move })), applyFaceletMove(labels, move), move);
  }
  for (const axis of 'xyz') for (const modifier of ['', "'", '2', '4']) {
    const move = axis + modifier;
    assert.equal(rendered(planTurn({ move })), applyCubeRotation(labels, move), move);
  }
  for (const step of launchReplay) assert.ok(planTurn(step).angles.includes(step.rotationDegrees));
});
test('opposing, parallel, repeated and wide turns share one exact transition', () => {
  for (const physicalMoves of [['R',"L'"], ['R','L'], ['F2','B2'], ['U',"D'"], ['R',"M'"], ['E','E'], ["S'","S'"], ['M','M'], ['U','U','U'], ['S','S','S','S']]) {
    const plan = planTurn({ move: 'inferred', physicalMoves });
    assert.equal(rendered(plan),physicalMoves.reduce(applyFaceletMove,labels));
  }
  assert.equal(planTurn({ move: 'U3' }).angles[2], -270);
  assert.equal(turnFrames('Y', -270).length,4);
  assert.equal(turnFrames('Z', 360).at(-1).transform,'rotateZ(360deg)');
});
test('live coalescing requires correct timing, axis and contiguous snapshots', () => {
  const first = { move:'R', t:0, before:'a', after:'b' };
  const last = { move:"L'", t:2, before:'b', after:'c' };
  const pair = combineLiveTurns(first,last);
  assert.deepEqual(pair.physicalMoves,['R',"L'"]);
  assert.equal(pair.before,'a');
  assert.equal(pair.after,'c');
  for (const change of [{ before:'d' }, { approximate:true }, { t:6 }, { move:'U' }, { move:"R'" }]) {
    assert.equal(combineLiveTurns(first,{...last,...change}),null);
  }
  assert.equal(combineLiveTurns({ ...first, localTimestamp:0, cubeTimestamp:0 },{ ...last, localTimestamp:1, cubeTimestamp:60 }),null);
});
test('back steps invert the entire visual turn and exchange the exact two snapshots', () => {
  for (const moves of [['M2'], ['E'], ["S'"], ['U3'], ["R'",'L'], ['M','M'], ['y2']]) {
    const step = { label:moves[0], physicalMoves:moves, before:'a', after:'b' };
    const forward = replayEvent(step,155), back = replayEvent(step,155,true);
    assert.equal(back.before,forward.after);
    assert.equal(back.after,forward.before);
    const angles = planTurn(forward).angles;
    planTurn(back).angles.forEach((angle,i) => assert.equal(angle + angles[i],0));
  }
});
