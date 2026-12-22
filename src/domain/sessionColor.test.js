import test from 'node:test';
import assert from 'node:assert/strict';
import { hexColor, toHSV, toHex } from './sessionColor.js';
import { catalog, colors } from './sessions.js';
import { exportBackup } from './backup.js';

test('presets, custom colors and grayscale round-trip through HSV',()=>{
  for (const hex of [...colors,'#000000','#ffffff','#808080','#00ff00','#1400ff','#fe0023','#deadbe'])
    assert.equal(toHex(toHSV(hex)),hex);
  assert.equal(toHex({h:360,s:1,v:1}),'#ff0000');
  assert.equal(toHex({h:180,s:1,v:1}),'#00ffff');
});
test('session colors accept only six hex digits with optional hash',()=>{
  assert.equal(hexColor(' 00ADff '),'#00adff');
  for(const bad of ['#ff','rgb(0,0,0)','url(x)',null,42,'#gggggg','#00000000']) {
    assert.equal(hexColor(bad),null);
    assert.equal(catalog({list:[{id:'main',name:'Test',color:bad}]}).list[0].color,colors[0]);
  }
});
test('custom session color survives reload and backup catalog import',()=>{
  const initial=catalog({list:[{id:'custom',name:'Practice',color:'#012abc'}],activeId:'custom'});
  const loaded=catalog(JSON.parse(JSON.stringify(initial)));
  assert.equal(loaded.list[1].color,'#012abc');
  const backup=JSON.parse(exportBackup([],{},loaded.list));
  assert.equal(catalog({list:backup.sessions}).list[1].color,'#012abc');
});
