import test from 'node:test';
import assert from 'node:assert/strict';
import { snapDrag } from './homeSnap.js';
import { positionBounds } from './homePosition.js';

const view = {width:400,height:800,left:8,right:8,top:8,bottom:8,scroll:120,pageHeight:1800};
const rect = {width:80,height:40};
const peer = {left:60,top:90,width:130,height:100};
const drag = (x,y,options={}) => snapDrag(rect,view,[peer],{x,y,...options});

test('screen center wins over a nearby guide on both axes and persists through projection', () => {
  const close = {left:155,top:384,width:80,height:40};
  const result = snapDrag(rect,view,[close],{x:155,y:384});
  assert.deepEqual(result.guides,{x:200,y:400});
  assert.deepEqual(result.target,{x:160,y:380});
  assert.deepEqual(positionBounds(rect,view,false).project(result.point),result.target);
  assert.equal(result.point.y,492);
});

test('different sizes align on left, right, center and adjoining edges independently', () => {
  assert.deepEqual(drag(63,92).target,{x:60,y:90});
  assert.deepEqual(drag(109,148).target,{x:110,y:150});
  assert.deepEqual(drag(87,119).guides,{x:125,y:140});
  assert.deepEqual(drag(191,49).target,{x:190,y:50});
  assert.deepEqual(drag(63,250).guides,{x:60,y:undefined});
});

test('snap threshold is wider for touch and releases beyond the small hold margin', () => {
  assert.equal(drag(68,200).guides.x,undefined);
  assert.equal(drag(68,200,{touch:true}).guides.x,60);
  assert.equal(drag(68,200,{previous:{x:60}}).guides.x,60);
  assert.equal(drag(69,200,{previous:{x:60}}).guides.x,undefined);
});
test('hidden, off-screen or unsafe edges do not attract a visible item', () => {
  const peers = [{...peer,width:0},{...peer,top:810},{...peer,left:500}];
  const result = snapDrag(rect,view,peers,{x:62,y:94});
  assert.deepEqual(result.guides,{x:undefined,y:undefined});
  const edge = snapDrag(rect,view,[{...peer,left:6,top:6}],{x:4,y:4});
  assert.deepEqual(edge.target,{x:8,y:8});
  assert.deepEqual(edge.guides,{x:undefined,y:undefined});
});
test('pinned items keep their center independently of page scroll', () => {
  const result = drag(161,382,{pinned:true});
  assert.deepEqual(result.point,{x:.5,y:.5});
  assert.deepEqual(positionBounds(rect,{...view,scroll:550},true).project(result.point),result.target);
});
test('a tall recent solves section can be centered horizontally without jumping vertically', () => {
  const result = snapDrag({width:350,height:975},view,[],{x:22,y:-96});
  assert.deepEqual(result.target,{x:25,y:-96});
  assert.deepEqual(result.guides,{x:200,y:undefined});
});
