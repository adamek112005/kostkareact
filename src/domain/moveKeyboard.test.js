import test from 'node:test';
import assert from 'node:assert/strict';
import { movePads, changeMoves, scrambleKeyError } from './moveKeyboard.js';
import { parseEditedMoves } from './reconstructionEdits.js';
import { parseCustomScramble } from './customScramble.js';

test('only basic face keys are accepted in manual scramble entry', () => {
  for (const [tab,keys] of Object.entries(movePads)) for (const key of keys) {
    for (const suffix of ['', "'", '2']) {
      const token = key + suffix;
      assert.equal(!!scrambleKeyError(token), tab !== 'Faces');
      if (tab === 'Faces') assert.equal(parseCustomScramble(token).scramble,token);
      assert.equal(parseEditedMoves(token).length,1);
    }
  }
  assert.ok(scrambleKeyError('U R r'));
  assert.equal(scrambleKeyError("U’ D F2 R3"),'');
  assert.deepEqual(movePads['MES / xyz'],['M','E','S','x','y','z']);
});
test('replace, modify, remove and clear without changing neighbors', () => {
  const change = (text,key,index=null) => changeMoves(text,index,key).text;
  assert.equal(change('R U F','Rw',1),'R Rw F');
  assert.equal(change('R Rw F',"'",1),"R Rw' F");
  assert.equal(change("R Rw' F",'2',1),'R Rw2 F');
  assert.equal(change('R Rw2 F','2',1),'R Rw F');
  assert.equal(change('R Rw2 F','delete',1),'R F');
  assert.equal(change('R F','delete'),'R');
  assert.equal(change('R','clear'),'');
  assert.equal(change('',"'"),'');
  assert.equal(change("R U3",'x'),"R U3 x");
});
