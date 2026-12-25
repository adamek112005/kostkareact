import test from 'node:test';
import assert from 'node:assert/strict';
import { assign, catalog, groupHistory, puzzleOf, relocate, sessionOf } from './sessions.js';
import { exportBackup, parseBackup, planBackupImport } from './backup.js';
import { encodeStoredSolve, decodeSolve } from '../services/solveCodec.js';

const old = Object.freeze({id:9,time:12.45,ms:12451,moves:[{m:'R',t:0},{m:'U',t:127}],scramble:"U' R'"});
const other = assign({...old,id:10,plus2:true},'practice');

test('legacy history defaults to Main Session and 3x3 without rewriting old rows',()=>{
  const data = catalog(null,[old]);
  assert.equal(data.list[0].name,'Main Session');
  assert.equal(sessionOf(old),data.activeId);
  assert.equal(puzzleOf(old),'3x3');
  assert.equal(groupHistory([old]).get('main').rows[0],old);
  assert.equal(other.puzzle,'3x3');
});
test('session groups isolate penalties, order and records',()=>{
  const dnf = {...other,id:11,dnf:true,time:3};
  const groups = groupHistory([dnf,other,old]);
  assert.deepEqual(groups.get('practice').rows,[dnf,other]);
  assert.equal(groups.get('practice').best,14.45);
  assert.equal(groups.get('main').best,12.45);
});
test('moving and merging preserves precision, moves, order and unrelated results',()=>{
  const rows=[other,old,{...old,id:8}];
  const moved=relocate(rows,'main','practice',[9]);
  assert.equal(moved[2],rows[2]);
  assert.deepEqual(moved[1],{...old,sessionId:'practice'});
  assert.deepEqual(relocate(moved,'practice','main').map(sessionOf),['main','main','main']);
  assert.throws(()=>relocate(rows,'main','all'));
});
test('archived and damaged session metadata never hides history permanently',()=>{
  const data=catalog({activeId:'x',list:[{id:'x',name:'Old',archived:true},{id:'main',name:'Main Session',archived:true},null]},[old,other]);
  assert.equal(data.activeId,'main');
  assert.equal(data.list[0].archived,false);
  assert.ok(data.list.some(s=>s.id==='practice'));
});
test('session metadata and puzzle survive backup and compact storage',()=>{
  const list=catalog({list:[{id:'practice',name:'Practice',icon:'Bolt'}]}).list;
  const text=exportBackup([assign(old,'main'),other],{},list);
  assert.deepEqual(catalog({list:JSON.parse(text).sessions}).list,list);
  assert.deepEqual(parseBackup(text),[assign(old,'main'),other]);
  assert.deepEqual(decodeSolve(encodeStoredSolve(other)),other);
  assert.equal(planBackupImport([assign(old,'main')],[old]).duplicates,1);
  assert.equal(planBackupImport([{...old,puzzle:'2x2'}],[old]).duplicates,0);
});
