import assert from 'node:assert/strict';
import { VERIFY_ENGINE, getF2lCaseFacelets, renderF2lDiagramSvg } from '../src/domain/diagrams.js';
import { classifyF2lPair, ollDigits, canonOll, pllPerm, canonPll } from '../src/domain/cubeEngine.js';
import { OLL_CASES, PLL_CASES, F2L_CASES } from '../src/domain/algorithms.js';
import { RECOMMENDED_ALGORITHMS as R, F2L_CASE_SETUPS as S, ADVANCED_F2L_CASES as A } from '../src/domain/recommendedAlgorithms.js';
import { SPEEDCUBEDB_CASES as SCDB } from '../src/domain/speedcubedbCases.js';
const inv=s=>VERIFY_ENGINE.applyInverseAndRecenter(VERIFY_ENGINE.parseAlg(s));
const invert=s=>s.trim().split(/\s+/).reverse().map(t=>t.endsWith('2')?t:t.endsWith("'")?t.slice(0,-1):t+"'").join(' ');
const forward=s=>inv(invert(s));
const solved='UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';
const pair=[29,26,15,23,12],cross=[28,25,30,43,32,16,34,52],other=[27,44,24,33,53,42,35,17,51,21,41,39,50,14,48];
const lower=[...Array(54).keys()].filter(i=>i>=9&&(Math.floor(i/9)===3||i%9>=3));
const same=(a,b,idx)=>idx.every(i=>a[i]===b[i]);
const pieces=[[0,36,47],[2,45,11],[8,9,20],[6,18,38],[27,44,24],[29,26,15],[35,17,51],[33,53,42],[1,46],[5,10],[7,19],[3,37],[28,25],[32,16],[34,52],[30,43],[21,41],[23,12],[14,48],[39,50],...[4,13,22,31,40,49].map(index=>[index])];
function assertHiddenYellowPieces(item) {
 const real=forward(item.setup), visible=getF2lCaseFacelets(item), palette={D:'U',F:'B',B:'F',R:'R',L:'L'};
 const hidden=new Set(pieces.filter(piece=>piece.some(index=>real[index]==='U')).flat());
 assert.equal(visible.length,54,`${item.id}: interactive cube`);
 assert.ok([...visible].every((color,index)=>color===(hidden.has(index)?'?':palette[real[index]])),`${item.id}: hide exactly yellow cubies`);
 const fills=[...renderF2lDiagramSvg(item.id,90,item).matchAll(/<polygon [^>]*fill="([^"]+)"/g)].map(match=>match[1]);
 const indexes=[...Array(9).keys(),...Array(9).keys()].map((n,i)=>i<9?n:n+18).concat([...Array(9).keys()].map(n=>n+9));
 const colors={D:'#f8fafc',F:'#3b82f6',B:'#22c55e',R:'#ef4444',L:'#f97316'};
 assert.equal(fills.length,27,`${item.id}: isometric diagram`);
 assert.ok(fills.every((color,index)=>color===(hidden.has(indexes[index])?'#334155':colors[real[indexes[index]]])),`${item.id}: list and model match`);
}
let total=0;
for(const [name,cases] of [['OLL',OLL_CASES],['PLL',PLL_CASES],['F2L',F2L_CASES]]){
 for(const item of cases){
  const choices=R[name][item.id];assert.ok(choices?.length>=1&&choices.length<=5,`${name} ${item.id}: choice count`);
  assert.equal(new Set(choices.map(c=>c.alg)).size,choices.length,`${name} ${item.id}: duplicates`);
  const initial=name==='F2L'?forward(S[item.id]):inv(choices[0].alg);
  if(name==='F2L')assert.equal(classifyF2lPair(initial,'D',['F','R']),item.id,`F2L ${item.id}: signature`);
  const orig=inv(item.algs[0]);
  for(const {alg} of choices){
   assert.ok(VERIFY_ENGINE.parseAlg(alg),`${name} ${item.id}: parse`);
   if(name==='OLL') assert.equal(canonOll(ollDigits(inv(alg),'U')),canonOll(ollDigits(orig,'U')),`OLL ${item.id}`);
   if(name==='PLL') assert.equal(canonPll(pllPerm(inv(alg),'U')),canonPll(pllPerm(orig,'U')),`PLL ${item.id}`);
   if(name==='OLL') {const end=forward(invert(item.algs[0])+' '+alg);assert.ok(end.slice(0,9)==='UUUUUUUUU'&&same(end,solved,lower),`OLL ${item.id}: displayed orientation`);}
   if(name==='PLL') {const end=forward(invert(item.algs[0])+' '+alg),perm=pllPerm(end,'U');assert.ok(perm&&canonPll(perm)==='01234567'&&same(end,solved,lower),`PLL ${item.id}: displayed orientation`);}
   if(name==='F2L') {const end=forward(S[item.id]+' '+alg);assert.ok(same(end,solved,pair)&&same(initial,end,[...cross,...other]),`F2L ${item.id}: solve`);}
   total++;
  }
 }
}
assert.equal(A.length,126);assert.equal(new Set(A.map(c=>c.id)).size,A.length);
for(const item of A){
 assert.ok(item.algs.length>=1&&item.algs.length<=5,`${item.id}: choice count`);
 assert.equal((renderF2lDiagramSvg(item.id,90,item).match(/<polygon /g)||[]).length,27,`${item.id}: isometric diagram`);
 assertHiddenYellowPieces(item);
 assert.ok(!renderF2lDiagramSvg(item.id,90,item).includes('#facc15'),`${item.id}: no yellow in the list`);
 const before=forward(item.setup);
 for(const alg of item.algs){const end=forward(item.setup+' '+alg);assert.ok(same(end,solved,pair)&&same(before,end,cross),`${item.id}: solve`);total++;}
}
assert.equal(SCDB.length,54);
assert.equal(new Set(SCDB.map(item=>item.name)).size,54);
for (const item of SCDB) {
 assert.ok(item.algs.length>=1&&item.algs.length<=5,`${item.id}: choice count`);
 assertHiddenYellowPieces(item);
 assert.ok(!renderF2lDiagramSvg(item.id,90,item).includes('#facc15'),`${item.id}: no yellow in the list`);
 const before=forward(item.setup);
 const protectedSlots=[[27,44,24,21,41],[33,53,42,39,50],[35,17,51,14,48]].filter(slot=>same(before,solved,slot)).flat();
 for(const alg of item.algs){const end=forward(item.setup+' '+alg);assert.ok(same(end,solved,pair)&&same(before,end,[...cross,...protectedSlots]),`${item.id}: solution`);total++;}
}
console.log(`Verified ${total} algorithms across 57 OLL, 21 PLL, 41 F2L and 180 advanced cases.`);
