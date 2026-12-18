import test from 'node:test';
import assert from 'node:assert/strict';
import { fitScale, resizeFromCorner, setPosition } from './homePosition.js';
import { normalizePersonalization } from './personalization.js';

const view = {width:400,height:800,left:8,right:8,top:8,bottom:32};
const base = {width:100,height:60};
const start = {...base,left:40,top:120};

test('tile width and height follow the corner independently, including a second drag', () => {
  const scale = resizeFromCorner('tile-Best',base,start,view,50,-15);
  assert.deepEqual(scale,{scaleX:1.5,scaleY:.75});
  assert.deepEqual(resizeFromCorner('tile-Best',base,{...start,width:150,height:45},view,-50,15),{scaleX:1,scaleY:1});
});
test('resize limits avoid flipped tiles, screen overflow and distorted graphics', () => {
  assert.deepEqual(resizeFromCorner('tile-Best',base,start,view,-500,-400),{scaleX:.6,scaleY:.6});
  assert.deepEqual(resizeFromCorner('tile-Best',base,{...start,left:242,top:693},view,350,240),{scaleX:1.5,scaleY:1.25});
  assert.deepEqual(resizeFromCorner('cube',base,start,view,50,30),{scaleX:1.5,scaleY:1.5});
  assert.deepEqual(fitScale('chart',{width:240,height:240},view,{scaleX:2}),{scaleX:1.6,scaleY:1.6});
});
test('moving an already resized tile retains both scales through serialization and reset', () => {
  let profile = normalizePersonalization({});
  profile = setPosition(profile,'tile-ao5',{x:.7,y:120,scaleX:1.25,scaleY:2});
  profile = setPosition(profile,'tile-ao5',{x:.4,y:75});
  const loaded = normalizePersonalization(JSON.parse(JSON.stringify(profile)));
  assert.deepEqual(loaded.home.positions['tile-ao5'],{x:.4,y:75,scaleX:1.25,scaleY:2});
  assert.deepEqual(setPosition(loaded,'tile-ao5',null).home.positions,{});
});
test('legacy coordinates and invalid scale values have safe defaults', () => {
  const profile = normalizePersonalization({home:{positions:{
    timer:{x:.5,y:2}, menu:{x:1,y:3,scaleX:NaN}, 'tile-Best':{x:0,y:0,scaleX:20,scaleY:.01}
  }}});
  assert.deepEqual(profile.home.positions,{timer:{x:.5,y:2}, menu:{x:1,y:3}, 'tile-Best':{x:0,y:0,scaleX:3,scaleY:.6}});
});
