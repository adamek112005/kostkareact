import { visibleRecentCount, recentSettings, recentDate } from './recentColumns.js';
import { positionBounds, setPosition } from './homePosition.js';
import { editAllTileStyles, tileLabel, tileContent, HOME_ELEMENTS, TILE_SHAPES, canHide, setVisibility } from './homeLayout.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePersonalization, applyThemePreset } from './personalization.js';
import { resetHomeLayout, ICONS, BUBBLES, changeTile, elementProps, nextTileId, metricFor, TIMER_ROWS } from './homeLayout.js';
import { getSummarySelections } from './summarySelections.js';

test('session name visibility persists separately from the legacy icon-only mode', () => {
  const saved = session => normalizePersonalization({home:{items:{session}}}).home.items.session;
  assert.deepEqual(saved(saved({hideName:true})),{hideName:true});
  assert.deepEqual(saved({hideName:true,iconOnly:true}),{iconOnly:true});
  assert.equal(saved({hideName:'false'}),undefined);
});

test('Connect keeps a deliberately empty label and independent indicators after save', () => {
  const saved = connect => {
    const profile = normalizePersonalization({home:{items:{connect}}});
    return normalizePersonalization(JSON.parse(JSON.stringify(profile))).home.items.connect;
  };
  for (const key of ['showConnectionIcon','showBatteryIcon','showBatteryPercent']) {
    const input = { text:'', icon:'Signal', [key]:false };
    assert.deepEqual(saved(input),input);
  }
  assert.deepEqual(saved({icon:'Text'}),{showConnectionIcon:false});
  assert.deepEqual(saved({icon:'Text',iconOnly:true}),{iconOnly:true});
  assert.equal(saved({text:null,showBatteryIcon:'false'}),undefined);
});

test('notices shift saved home positions without changing the profile or fixed navigation', () => {
  const view = { width:390, height:844, pageHeight:1400, top:8, bottom:8, left:8, right:8, scroll:120 };
  const rect = { width:180, height:120 };
  const point = { x:.5, y:370 };
  const withNotice = { ...view, noticeHeight:96, pageHeight:1496 };
  const before = positionBounds(rect, view, false).project(point);
  const bounds = positionBounds(rect, withNotice, false);
  const after = bounds.project(point);
  assert.deepEqual(after, { ...before, y:before.y + 96 });
  assert.deepEqual(bounds.capture(after.x, after.y), point);
  const pinned = { x:.5, y:.8 };
  assert.deepEqual(positionBounds(rect, view, true).project(pinned), positionBounds(rect, withNotice, true).project(pinned));
});

test('legacy tiles, malformed styles and unknown home items normalize safely', () => {
  const p = normalizePersonalization({ tiles:{ metrics:{ Best:'unknown' } }, home:{
    rows:['timer','timer','bad'], items:{ timer:{ x:100, radius:-1, background:'url(x)', color:'#ffaa11', weight:NaN }, menu:{ icon:'script' }, unknown:{ x:1 } }
  } });
  assert.deepEqual(p.home.rows,['timer', ...TIMER_ROWS.slice(0,3)]);
  assert.deepEqual(p.home.items,{timer:{x:14,radius:0,color:'#ffaa11'}});
  assert.equal(metricFor(p.tiles,'Best'),'Best');
  assert.equal(elementProps(p,'timer').style.color,'#ffaa11');
  assert.deepEqual(normalizePersonalization(p),p);
});
test('independent statistic tiles survive saves, reordering and theme changes', () => {
  let p = normalizePersonalization({ tiles:{ colors:{ Best:'#aa22ff' } }, home:{ items:{ 'tile-Best':{ size:123 } } } });
  const modify = (...args) => { p = normalizePersonalization(changeTile(p,...args)); };
  modify('duplicate','Best');
  assert.equal(p.tiles.colors.extra1,'#aa22ff');
  assert.equal(p.home.items['tile-extra1'].size,123);
  modify('metric','extra1','TPS');
  modify('move','extra1',-1);
  modify('hide','Best');
  p = applyThemePreset(JSON.parse(JSON.stringify(p)), 'neon');
  assert.equal(p.tiles.order[0],'extra1');
  assert.equal(metricFor(p.tiles,'extra1'),'TPS');
  assert.equal(p.tiles.visible.includes('Best'),false);
  modify('show','Best');
  modify('remove','extra1');
  assert.equal(p.home.items['tile-extra1'],undefined);
  assert.equal(nextTileId(p.tiles),'extra1');
  for (let i=0;i<15;i++) modify('add');
  assert.equal(p.tiles.order.length,12);
  assert.equal(nextTileId(p.tiles),undefined);
});
test('ao100 tiles link to their actual window with trimmed extremes', () => {
  const selection = getSummarySelections(Array.from({ length:105 }, (_, index) => ({ time:index+1 }))).ao100;
  assert.equal(selection.value,'50.50');
  assert.equal(selection.items.length,100);
  assert.equal(selection.items.filter(item => item.excluded).length,10);
});
test('recent columns retain legacy visibility, allow hiding all and repair malformed order', () => {
  const tiles = normalizePersonalization({ tiles:{ showTps:false, showMoves:false } }).tiles;
  assert.deepEqual(tiles.columns.filter(k=>tiles[k]), ['showId','showTime']);
  const input = recentSettings({ columns:['showTps','unknown','showDate','showDate'], showDate:true });
  assert.deepEqual(input.columns, ['showTps','showDate','showId','showTime','showMoves']);
  for (const key of input.columns) input[key] = false;
  const p = applyThemePreset({ tiles:input },'daylight');
  assert.deepEqual(p.tiles.columns,input.columns);
  assert.equal(p.tiles.columns.some(key=>p.tiles[key]),false);
});
test('recent date uses recorded dates, including imported dates, never infers missing ones', () => {
  assert.equal(recentDate({}), null);
  assert.equal(recentDate({ solvedAt:'bad' }), null);
  const iso = '2026-03-15T12:00:00.000Z';
  assert.equal(recentDate({ solvedAt:iso }).toISOString(),iso);
  assert.equal(recentDate({ source:{ app:'csTimer',record:[0,0,0,Date.parse(iso)/1000] } }).toISOString(),iso);
});
test('position bounds account for scrolling, safe insets, orientation and pinned controls', () => {
  const view = { width:390, height:760, pageHeight:1300, scroll:120, left:8, top:24, right:8, bottom:32 };
  const rect = { width:90, height:60 };
  const bounds = positionBounds(rect,view,false);
  const point = bounds.capture(600,820);
  assert.deepEqual(bounds.project(point),{ x:292,y:668 });
  assert.deepEqual(bounds.project(bounds.capture(-30,-20)),{ x:8,y:24 });
  assert.equal(positionBounds(rect,{...view,width:320},false).project(point).x,222);
  const fixed = positionBounds(rect,view,true);
  assert.deepEqual(fixed.capture(390,760),{x:1,y:1});
  assert.equal(positionBounds(rect,{...view,height:330},true).project({x:1,y:1}).y,238);
});
test('positions, plain text, bubble and independent tile controls survive profile round trip', () => {
  let profile = normalizePersonalization({home:{ items:{
    'tile-Best':{ text:'<example>', tileShape:'diamond', frame:false, fill:false },
    scramble:{shape:'cloud', opacity:0}, menu:{tileShape:'bad'},
  }, positions:{ menu:{x:4,y:-1}, invalid:{x:0,y:0}, connect:{x:'3',y:42} } }});
  profile = setPosition(profile,'recentGroup',{ x:.5,y:429 });
  profile = normalizePersonalization(changeTile(profile,'metric','Best','Text'));
  assert.deepEqual(profile.home.positions,{menu:{x:1,y:0},'recentGroup':{x:.5,y:429}});
  assert.deepEqual(setPosition(profile,'recentGroup',null).home.positions,{menu:{x:1,y:0}});
  assert.equal(tileLabel(profile,'Best'),'<example>');
  assert.equal(tileContent(profile,'Best').value,false);
  const props = elementProps(profile,'tile-Best');
  assert.equal(props.style['--diamond-line'],'transparent');
  assert.equal(props.style['--diamond-fill'],'transparent');
  assert.equal(profile.home.items.scramble.shape,'cloud');
  assert.deepEqual(normalizePersonalization(JSON.parse(JSON.stringify(profile))),profile);
});
test('required controls ignore visibility changes, including in an imported profile', () => {
  const essential = ['connect','menu','timer','scramble','cube'];
  for (const id of Object.keys(HOME_ELEMENTS)) {
    const input = { home:{ items:{ [id]:{ hidden:true, frame:false, borderWidth:4 } } } };
    const p = normalizePersonalization(input);
    assert.equal(canHide(id), !essential.includes(id));
    const props = elementProps(p,id);
    assert.equal(props.style.border,'none');
    assert.equal(!!props['data-hidden'], !essential.includes(id));
    const visible = normalizePersonalization(setVisibility(p,id,true));
    assert.equal(elementProps(visible,id)['data-hidden'], undefined);
    if (essential.includes(id)) assert.equal(setVisibility(visible,id,false),visible);
  }
  const cloud = normalizePersonalization({home:{items:{scramble:{shape:'cloud',frame:false,borderWidth:3}}}});
  assert.equal(elementProps(cloud,'scramble').style['--cloud-width'],'0px');
});
test('recent solves have a single anchor, no per-row offsets and a bounded row count', () => {
  const point = {x:.45,y:52};
  const p = normalizePersonalization({ home:{positions:{'result-3':point,recentGroup:point,result:point,recent:point,more:point},
    items:{ result:{x:4,y:2,radius:14},more:{y:12}, recent:{x:4} } } });
  assert.deepEqual(p.home.positions,{recentGroup:point});
  assert.deepEqual(p.home.items,{result:{radius:14}});
  assert.equal(p.tiles.recentCount,5);
  for (const [value,expected] of [[0,1],[9,9],[900,50],[NaN,5]]) assert.equal(recentSettings({recentCount:value}).recentCount,expected);
  const view = {width:380,height:600,pageHeight:1800,scroll:300,top:8,left:8,right:8,bottom:8};
  const bounds = positionBounds({width:330,height:900},view,false);
  assert.equal(bounds.project(bounds.capture(12,-110)).y,-110);
});
test('legacy shapes and unknown textures fall back without losing other preferences', () => {
  assert.deepEqual(Object.keys(TILE_SHAPES),['auto','square','diamond','circle']);
  for (const tileShape of ['rounded','pill']) {
    const p = normalizePersonalization({cubeTexture:'unknown', home:{items:{'tile-Best':{tileShape,radius:9}}}});
    assert.deepEqual(p.home.items['tile-Best'],{radius:9});
    assert.equal(p.cubeTexture,'cubert');
  }
  const p = applyThemePreset({cubeTexture:'carbon',home:{items:{result:{tileShape:'diamond',radius:22}}}},'neon');
  assert.equal(p.cubeTexture,'carbon');
  assert.equal(p.home.items.result.radius,22);
});

test('layout reset keeps metrics, visibility, colors, recent settings and texture', () => {
  const p = normalizePersonalization({ cubeTexture:'carbon', theme:'neon', neonVariant:'green',
    home:{ rows:['cube'], items:{chart:{placement:'left',hidden:true},timer:{x:3, weight:500}},
      positions:{cube:{x:.5,y:80}} },
    tiles:{ order:['extra1','ao12'], metrics:{extra1:'Text'}, showDate:true, recentCount:12 } });
  const result = normalizePersonalization(resetHomeLayout(p));
  assert.deepEqual(result.home.rows, TIMER_ROWS);
  assert.deepEqual(result.home.positions, {});
  assert.deepEqual(result.home.items, {timer:{weight:500},chart:{hidden:true}});
  assert.equal(result.tiles.order.at(-1),'extra1');
  assert.equal(result.tiles.metrics.extra1,'Text');
  assert.equal(result.tiles.recentCount,12);
  assert.equal(result.tiles.showDate,true);
  assert.equal(result.neonVariant,'green');
  assert.equal(result.cubeTexture,'carbon');
  assert.equal(p.home.items.timer.x,3);
});

test('every icon and bubble setting survives profile round trips', () => {
  for (const [id, icons] of Object.entries(ICONS)) for (const icon of icons) {
    const p = normalizePersonalization({home:{items:{[id]:{icon}}}});
    assert.equal(normalizePersonalization(JSON.parse(JSON.stringify(p))).home.items[id].icon, icon);
  }
  for (const shape of Object.keys(BUBBLES)) {
    const p = normalizePersonalization({home:{items:{scramble:{shape,opacity:0,frame:false}}}});
    assert.deepEqual(p.home.items.scramble,{shape,opacity:0,frame:false});
  }
});

test('bulk editing preserves individual tile data, visibility, placement and result cards', () => {
  const original = normalizePersonalization({home:{items:{'tile-Best':{text:'PB',radius:8,x:3},result:{tileShape:'square'}}}});
  const edited = normalizePersonalization(editAllTileStyles(editAllTileStyles(original,'tileShape','circle'),'fillColor','#abcdef'));
  for (const id of edited.tiles.order) {
    assert.equal(elementProps(edited,'tile-'+id).style.borderRadius,'50%');
    assert.equal(edited.tiles.colors[id],'#abcdef');
  }
  assert.equal(edited.home.items.result.tileShape,'square');
  assert.equal(edited.home.items['tile-Best'].text,'PB');
  assert.equal(original.home.items['tile-Best'].tileShape,undefined);
  assert.deepEqual(edited.tiles.visible,original.tiles.visible);
  const reset = normalizePersonalization(editAllTileStyles(edited,'reset'));
  assert.deepEqual(reset.home.items['tile-Best'],{text:'PB',x:3});
});

test('recent count reflects visible results, never preview placeholders', () => {
  const tiles = recentSettings({recentCount: 7});
  assert.equal(visibleRecentCount(tiles, 100), 7);
  assert.equal(visibleRecentCount(tiles, 3), 3);
  assert.equal(visibleRecentCount(tiles, 0), 0);
  assert.equal(visibleRecentCount(tiles, 10, true), 0);
  assert.equal(visibleRecentCount({...tiles, columns: ['showDate']}, 10), 0);
});

test('Connect and session independently retain icon-only mode and reject malformed preferences',()=>{
  for (const id of ['connect','session']) {
    const p = normalizePersonalization({home:{items:{[id]:{iconOnly:true},timer:{iconOnly:true}}}});
    assert.equal(normalizePersonalization(p).home.items[id].iconOnly,true);
    assert.equal(p.home.items[id==='session'?'connect':'session']?.iconOnly,undefined);
    assert.equal(p.home.items.timer?.iconOnly,undefined);
    assert.equal(normalizePersonalization({home:{items:{[id]:{iconOnly:'false'}}}}).home.items[id]?.iconOnly,undefined);
  }
});
