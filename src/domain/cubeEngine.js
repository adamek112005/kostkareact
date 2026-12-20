import { F2L_CASES } from './algorithms.js';
import { normalizeFaceMove } from './faceMove.js';
import { combineLastLayerSteps } from './stepStats.js';
const SOLVED_FACELETS = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';
    const FACE_PERMS = (() => {
      const faces = ['U', 'R', 'F', 'D', 'L', 'B', 'M', 'E', 'S', 'x', 'y', 'z', 'u', 'r', 'f', 'd', 'l', 'b'];
      const stickers = [];
      for (const f of faces.slice(0, 6)) {
        for (let k = 0; k < 9; k++) {
          const r = Math.floor(k / 3);
          const c = k % 3;
          let p, n;
          if (f === 'U')      { p = [c - 1, 1, r - 1];     n = [0, 1, 0]; }
          else if (f === 'R') { p = [1, 1 - r, 1 - c];     n = [1, 0, 0]; }
          else if (f === 'F') { p = [c - 1, 1 - r, 1];     n = [0, 0, 1]; }
          else if (f === 'D') { p = [c - 1, -1, 1 - r];    n = [0, -1, 0]; }
          else if (f === 'L') { p = [-1, 1 - r, c - 1];    n = [-1, 0, 0]; }
          else                { p = [1 - c, 1 - r, -1];    n = [0, 0, -1]; }
          stickers.push({ p, n });
        }
      }
      const key = (p, n) => `${p[0]},${p[1]},${p[2]}|${n[0]},${n[1]},${n[2]}`;
      const lookup = new Map();
      stickers.forEach((s, idx) => lookup.set(key(s.p, s.n), idx));

      const rotFns = {
        U: ([x, y, z]) => [-z, y, x],
        D: ([x, y, z]) => [z, y, -x],
        R: ([x, y, z]) => [x, z, -y],
        L: ([x, y, z]) => [x, -z, y],
        F: ([x, y, z]) => [y, -x, z],
        B: ([x, y, z]) => [-y, x, z],
        M: ([x, y, z]) => [x, -z, y],
        E: ([x, y, z]) => [z, y, -x],
        S: ([x, y, z]) => [y, -x, z],
        x: ([x, y, z]) => [x, z, -y],
        y: ([x, y, z]) => [-z, y, x],
        z: ([x, y, z]) => [y, -x, z],
        u: ([x, y, z]) => [-z, y, x], d: ([x, y, z]) => [z, y, -x],
        r: ([x, y, z]) => [x, z, -y], l: ([x, y, z]) => [x, -z, y],
        f: ([x, y, z]) => [y, -x, z], b: ([x, y, z]) => [-y, x, z]
      };
      const inLayer = {
        U: ([x, y, z]) => y === 1,
        D: ([x, y, z]) => y === -1,
        R: ([x, y, z]) => x === 1,
        L: ([x, y, z]) => x === -1,
        F: ([x, y, z]) => z === 1,
        B: ([x, y, z]) => z === -1,
        M: ([x, y, z]) => x === 0,
        E: ([x, y, z]) => y === 0,
        S: ([x, y, z]) => z === 0,
        x: () => true,
        y: () => true,
        z: () => true,
        u: ([, y]) => y >= 0, d: ([, y]) => y <= 0,
        r: ([x]) => x >= 0, l: ([x]) => x <= 0,
        f: ([, , z]) => z >= 0, b: ([, , z]) => z <= 0
      };

      const perms = {};
      for (const f of faces) {
        const q1 = new Array(54);
        for (let i = 0; i < 54; i++) {
          const { p, n } = stickers[i];
          if (inLayer[f](p)) {
            q1[i] = lookup.get(key(rotFns[f](p), rotFns[f](n)));
          } else {
            q1[i] = i;
          }
        }
        const q2 = new Array(54);
        const q3 = new Array(54);
        for (let i = 0; i < 54; i++) {
          q2[i] = q1[q1[i]];
          q3[i] = q1[q2[i]];
        }
        perms[f] = [null, q1, q2, q3];
      }
      return perms;
    })();

    function applyFaceletMove(facelets, moveStr) {
      if (!moveStr || typeof moveStr !== 'string') return facelets;
      // Four quarter turns are a complete revolution; retaining this notation
      // lets reconstruction animate it without changing the resulting state.
      if (/^(?:[URFDLB]w|[URFDLBurfdlbMESmes])4'?$/.test(moveStr.trim())) return facelets;
      const move = normalizeFaceMove(moveStr);
      if (!move) return facelets;
      const f = move[0];
      const q = move.endsWith('2') ? 2 : (move.endsWith("'") ? 3 : 1);
      const perm = FACE_PERMS[f][q];
      const next = new Array(54);
      for (let i = 0; i < 54; i++) {
        next[perm[i]] = facelets[i];
      }
      return next.join('');
    }

    // Whole-cube rotations are used to orient reconstruction without changing
    // the interpretation of face and slice turns elsewhere in the app.
    function applyCubeRotation(facelets, rotation) {
      if (/^[xyz]4'?$/.test(rotation || '')) return facelets;
      const match = /^([xyz])([123])?(')?$/.exec(rotation || '');
      if (!match) return facelets;
      const turns = Number(match[2] || 1);
      const q = match[3] ? 4 - turns : turns;
      const perm = FACE_PERMS[rotation[0]][q];
      const next = new Array(54);
      for (let i = 0; i < 54; i++) next[perm[i]] = facelets[i];
      return next.join('');
    }

    function computeMoveCount(moves) {
      if (!moves || !moves.length) return 0;
      const filtered = moves
        .map(x => (typeof x === 'string' ? x : x.m))
        .filter(m => m && !/^[xyz]/i.test(m));
      let count = 0;
      let i = 0;
      while (i < filtered.length) {
        const cur = filtered[i];
        const next = filtered[i + 1];
        if (next && cur === next && !cur.includes('2')) {
          count++;
          i += 2;
        } else {
          count++;
          i++;
        }
      }
      return count;
    }

    const FACE_L = 'URFDLB';
    const OPP = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };
    const CROSS_COLOR = { U: 'white', D: 'yellow', F: 'green', B: 'blue', R: 'red', L: 'orange' };
    const TOP_CUBIES = {U:[[0,36,47],[1,46],[2,45,11],[5,10],[8,9,20],[7,19],[6,18,38],[3,37]],R:[[9,20,8],[10,5],[11,2,45],[14,48],[17,51,35],[16,32],[15,29,26],[12,23]],F:[[18,38,6],[19,7],[20,8,9],[23,12],[26,15,29],[25,28],[24,27,44],[21,41]],D:[[27,44,24],[28,25],[29,26,15],[32,16],[35,17,51],[34,52],[33,53,42],[30,43]],L:[[36,47,0],[37,3],[38,6,18],[41,21],[44,24,27],[43,30],[42,33,53],[39,50]],B:[[45,11,2],[46,1],[47,0,36],[50,39],[53,42,33],[52,34],[51,35,17],[48,14]]};
    const OLL_SIG = {'11211121':1,'11112121':2,'01212121':3,'01111111':4,'00212120':5,'00111110':6,'00202121':7,'01111010':8,'01101011':9,'01202021':10,'01212020':11,'00101111':12,'00212021':13,'01101110':14,'01202120':15,'00111011':16,'01110121':17,'01012111':18,'01011121':19,'01010101':20,'10201020':21,'10102020':22,'00002010':23,'00001020':24,'00100020':25,'00101010':26,'00202020':27,'00000101':28,'01011020':29,'00102101':30,'00011120':31,'00001121':32,'00011021':33,'00112001':34,'00110120':35,'00100121':36,'00210110':37,'00200111':38,'00110021':39,'01100120':40,'00201101':41,'01012010':42,'00012110':43,'00002111':44,'00012011':45,'00211001':46,'11112020':47,'10112120':48,'10102121':49,'10202111':50,'10212011':51,'10112021':52,'10211120':53,'10201121':54,'10211021':55,'11201120':56,'00010001':57};
    const PLL_SIG = {'01436527':'Aa','01632547':'Ab','03654721':'E','01276543':'F','01476325':'Ga','01652743':'Gb','03472165':'Gc','05276341':'Gd','05274163':'H','01256347':'Ja','01236745':'Jb','01674523':'Na','05634127':'Nb','03216547':'Ra','01432765':'Rb','01472563':'T','01274365':'Ua','01254763':'Ub','01654327':'V','01634725':'Y','03214765':'Z'};
    const OLL_NUM_TO_SIG = Object.fromEntries(Object.entries(OLL_SIG).map(([sig, num]) => [num, sig]));
    const PLL_NAME_TO_SIG = Object.fromEntries(Object.entries(PLL_SIG).map(([sig, name]) => [name, sig]));
const F2L_SIG_TO_ID = Object.fromEntries(F2L_CASES.map(c => [c.sig, c.id]));
    const faceOf = i => FACE_L[Math.floor(i / 9)];
    const minOver = (n, fn) => { let best = null; for (let a = 0; a < n; a++) { const s = fn(a); if (best === null || s < best) best = s; } return best; };
    function ollDigits(f, T) {
      const d = [];
      for (const cub of TOP_CUBIES[T]) {
        const j = cub.findIndex(i => f[i] === T);
        if (j < 0) return null;
        d.push(j);
      }
      return d;
    }
    const canonOll = d => minOver(4, a => d.map((_, i) => d[(i + 2 * a) % 8]).join(''));
    function pllPerm(f, T) {
      const key = (c, g) => c.slice(1).map(g).sort().join('');
      const home = TOP_CUBIES[T].map(c => key(c, faceOf));
      const p = [];
      for (const c of TOP_CUBIES[T]) {
        const h = home.indexOf(key(c, i => f[i]));
        if (h < 0) return null;
        p.push(h);
      }
      return p;
    }
    const canonPll = p => minOver(16, k => p.map((_, i) => (p[(i + 2 * (k >> 2)) % 8] + 2 * (k & 3)) % 8).join(''));
    const F2L_IDX = {};
    for (const T of FACE_L) {
      const top = new Set(TOP_CUBIES[T].flat());
      top.add(FACE_L.indexOf(T) * 9 + 4);
      F2L_IDX[T] = [...Array(54).keys()].filter(i => !top.has(i));
    }
    const f2lDone = (f, C) => F2L_IDX[OPP[C]].every(i => f[i] === faceOf(i));
    const crossDone = (f, C) => TOP_CUBIES[C].filter((_, i) => i % 2).every(([a, b]) => f[a] === C && f[b] === faceOf(b));
    const ollDone = (f, C) => { const T = OPP[C], b = FACE_L.indexOf(T) * 9; for (let k = 0; k < 9; k++) if (f[b + k] !== T) return false; return true; };

    const ALL_EDGES = [
      [1, 46], [5, 10], [7, 19], [3, 37],
      [28, 25], [32, 16], [34, 52], [30, 43],
      [21, 41], [23, 12], [14, 48], [39, 50]
    ];

    const F2L_SLOTS_BY_CROSS = (() => {
      const corners = [
        [0, 36, 47], [2, 45, 11], [8, 9, 20], [6, 18, 38],
        [27, 44, 24], [29, 26, 15], [35, 17, 51], [33, 53, 42]
      ];
      const map = {};
      for (const C of FACE_L) {
        const T = OPP[C];
        const slots = [];
        for (const corner of corners) {
          const cFaces = corner.map(faceOf);
          if (!cFaces.includes(C) || cFaces.includes(T)) continue;
          const adjFaces = cFaces.filter(x => x !== C).sort().join('');
          const edge = ALL_EDGES.find(e => e.map(faceOf).sort().join('') === adjFaces);
          if (!edge) continue;
          const stickers = [...corner, ...edge];
          const colors = cFaces.filter(x => x !== C);
          slots.push({
            stickers,
            colors,
            edgeHome: edge,
            check: f => stickers.every(i => f[i] === faceOf(i))
          });
        }
        map[C] = slots;
      }
      return map;
    })();

    function computeF2lSignature(f, C, slotColors) {
      const T = OPP[C];
      const slotSorted = slotColors.slice().sort().join('');
      const targetCornerKey = [C, ...slotColors].sort().join('');
      const cEntryHome = [0, 2, 4, 6].map(i => TOP_CUBIES[C][i]).find(e => e.map(faceOf).sort().join('') === targetCornerKey);
      if (!cEntryHome) return null;
      const A = faceOf(cEntryHome[1]);
      const eEntryHome = ALL_EDGES.find(e => e.map(faceOf).sort().join('') === slotSorted);
      if (!eEntryHome) return null;

      let cLoc = null, cRing = '-', cOri = 0;
      for (let r = 0; r < 4; r++) {
        const entry = TOP_CUBIES[T][2 * r];
        if (entry.map(i => f[i]).sort().join('') === targetCornerKey) {
          cLoc = 't';
          cRing = r;
          cOri = entry.findIndex(i => f[i] === C);
          break;
        }
      }
      if (!cLoc) {
        if (cEntryHome.map(i => f[i]).sort().join('') === targetCornerKey) {
          cLoc = 's';
          cRing = '-';
          cOri = cEntryHome.findIndex(i => f[i] === C);
        } else {
          return null;
        }
      }

      let eLoc = null, eRing = '-', eOri = 0;
      for (let r = 0; r < 4; r++) {
        const entry = TOP_CUBIES[T][2 * r + 1];
        if (entry.map(i => f[i]).sort().join('') === slotSorted) {
          eLoc = 't';
          eRing = r;
          eOri = f[entry[0]] === A ? 0 : 1;
          break;
        }
      }
      if (!eLoc) {
        if (eEntryHome.map(i => f[i]).sort().join('') === slotSorted) {
          eLoc = 's';
          eRing = '-';
          eOri = (f[eEntryHome[0]] === faceOf(eEntryHome[0]) && f[eEntryHome[1]] === faceOf(eEntryHome[1])) ? 0 : 1;
        } else {
          return null;
        }
      }

      return minOver(4, k => {
        const cr = cLoc === 't' ? (cRing + k) % 4 : '-';
        const er = eLoc === 't' ? (eRing + k) % 4 : '-';
        return `c${cLoc}${cr}o${cOri}e${eLoc}${er}o${eOri}`;
      });
    }

    function classifyF2lPair(f, C, slotColors) {
      const sig = computeF2lSignature(f, C, slotColors);
      if (!sig) return 'other';
      return F2L_SIG_TO_ID[sig] || 'other';
    }

    function analyzeSteps(solve, { f2lMetrics = true } = {}) {
      const isFace = m => /^[URFDLBurfdlbMES](?:2|4|')?$/.test(m);
      let f = SOLVED_FACELETS;
      for (const t of (solve.scramble || '').trim().split(/\s+/)) if (isFace(t)) f = applyFaceletMove(f, t);
      const mv = (solve.moves || []).filter(x => isFace(x.m));
      const st = [f];
      for (const x of mv) { f = applyFaceletMove(f, x.m); st.push(f); }
      const n = mv.length;
      const first = (pred, from = 0) => { for (let i = from; i <= n; i++) if (pred(st[i])) return i; return -1; };
      let C = null, f2l = -1;
      for (const c of FACE_L) {
        const i = first(s => f2lDone(s, c));
        if (i >= 0 && (f2l < 0 || i < f2l)) { f2l = i; C = c; }
      }
      let cross = -1;
      if (C === null) {
        for (const c of FACE_L) {
          const i = first(s => crossDone(s, c));
          if (i >= 0 && (cross < 0 || i < cross)) { cross = i; C = c; }
        }
        if (C === null) return null;
      } else {
        cross = first(s => crossDone(s, C));
      }
      const T = OPP[C];
      const oll = f2l >= 0 ? first(s => f2lDone(s, C) && ollDone(s, C), f2l) : -1;
      const solvedUpToAuf = s => s === SOLVED_FACELETS || [T, T + '2', T + "'"].some(move => applyFaceletMove(s, move) === SOLVED_FACELETS);
      const pll = oll >= 0 ? first(s => s === SOLVED_FACELETS, oll) : -1;
      let auf = -1;
      if (oll >= 0 && pll >= 0) {
        for (let i = oll; i <= pll; i++) {
          const onlyTopMovesRemain = mv.slice(i, pll).every(move => move.m[0] === T);
          if (solvedUpToAuf(st[i]) && onlyTopMovesRemain) { auf = i; break; }
        }
      }

      const slots = F2L_SLOTS_BY_CROSS[C];
      const solvedSet = i => (crossDone(st[i], C) ? slots.map((s, k) => (s.check(st[i]) ? k : -1)).filter(k => k >= 0) : null);
      const doneAt = new Map();
      let best = 0;
      for (let i = cross; i <= (f2l >= 0 ? f2l : n); i++) {
        const s = solvedSet(i);
        if (s && s.length > best) {
          s.forEach(k => { if (!doneAt.has(k)) doneAt.set(k, i); });
          best = s.length;
        }
      }
      const slotOrder = slots.map((_, k) => k).filter(k => doneAt.has(k)).sort((a, b) => doneAt.get(a) - doneAt.get(b) || a - b);

      const pllEnd = auf >= 0 ? auf : pll;
      const ends = [cross, ...[0, 1, 2, 3].map(k => (k < slotOrder.length ? doneAt.get(slotOrder[k]) : -1)), oll, pllEnd, auf >= 0 ? pll : -1];
      const ollSig = f2l >= 0 ? canonOll(ollDigits(st[f2l], T)) : null;
      const pllSig = oll >= 0 ? canonPll(pllPerm(st[oll], T)) : null;
      const ollNum = ollSig ? OLL_SIG[ollSig] : null;
      const pllName = pllSig ? (PLL_SIG[pllSig] || null) : null;
      const steps = [];
      let prev = 0, prevT = 0, sumRec = 0, sumExe = 0, sumTurns = 0;
      ends.forEach((end, k) => {
        const kind = k === 0 ? 'cross' : k <= 4 ? 'slot' : k === 5 ? 'oll' : k === 6 ? 'pll' : 'auf';
        const step = { kind, done: end >= 0 };
        const slotObj = (kind === 'slot' && k <= slotOrder.length) ? slots[slotOrder[k - 1]] : null;
        if (kind === 'slot') {
          if (slotObj) step.colors = slotObj.colors.slice();
          step.label = 'Slot ' + k;
        } else if (kind === 'cross') {
          step.label = 'Cross';
          step.colors = [C, C];
          step.chip = CROSS_COLOR[C];
        } else if (kind === 'oll') {
          step.label = 'OLL';
          step.chip = ollNum ? 'OLL ' + ollNum : 'OLL ?';
          step.skipped = end >= 0 && ollSig === '00000000';
          step.caseId = !step.done ? null : (step.skipped ? 'skip' : (ollNum || null));
        } else if (kind === 'pll') {
          step.label = 'PLL';
          step.chip = pllSig ? (pllName ? 'PLL ' + pllName : 'PLL ?') : '';
          step.skipped = end >= 0 && pllSig === '01234567';
          step.caseId = !step.done ? null : (step.skipped ? 'skip' : pllName);
        } else {
          step.label = 'AUF';
        }
        if (!step.done) { steps.push(step); return; }
        step.moveStart = prev;
        step.moveEnd = end;
        const seg = mv.slice(prev, end);
        if (kind === 'slot' && !f2lMetrics) {
          // Keep the boundaries required by reconstruction and later stages,
          // but do not classify pairs or calculate their statistics.
          step.statsUnavailable = seg.length > 0;
          if (!seg.length) step.skipped = true;
          if (seg.length) prevT = seg.at(-1).t;
          step.cum = prevT;
          prev = end;
          steps.push(step);
          return;
        }
        if (!seg.length) {
          step.skipped = true;
          if (kind === 'oll' || kind === 'pll') step.caseId = 'skip';
          step.cum = prevT;
        } else {
          if (kind === 'slot' && slotObj) {
            step.caseId = classifyF2lPair(st[prev], C, slotObj.colors);
          }
          const firstT = seg[0].t, lastT = seg[seg.length - 1].t;
          step.turns = computeMoveCount(seg);
          step.rec = kind === 'cross' ? 0 : firstT - prevT;
          step.exe = lastT - firstT;
          step.time = step.rec + step.exe;
          step.cum = lastT;
          step.tps = step.time > 0 ? step.turns / (step.time / 1000) : 0;
          sumRec += step.rec; sumExe += step.exe; sumTurns += step.turns;
          prevT = lastT;
        }
        prev = end;
        steps.push(step);
      });
      const totalTurns = f2lMetrics ? sumTurns : computeMoveCount(mv);
      const incompleteTotals = !f2lMetrics && steps.some(step => step.statsUnavailable);
      return { crossColor: CROSS_COLOR[C], steps, total: { rec: incompleteTotals ? null : sumRec, exe: incompleteTotals ? null : sumExe, time: prevT, turns: totalTurns, tps: prevT > 0 ? totalTurns / (prevT / 1000) : 0 } };
    }

    function extractSolveCases(solve) {
      let res = null;
      try { res = analyzeSteps(solve, { f2lMetrics: false }); } catch (e) { console.error(e); }
      if (!res || !Array.isArray(res.steps)) return { o: null, p: null, f: [] };
      res = combineLastLayerSteps(res);
      const ollStep = res.steps.find(st => st.kind === 'oll');
      const pllStep = res.steps.find(st => st.kind === 'pll');
      const o = (ollStep && ollStep.done && ollStep.caseId != null)
        ? [ollStep.caseId, Math.round(ollStep.time || 0), ollStep.turns || 0]
        : null;
      const p = (pllStep && pllStep.done && pllStep.caseId != null)
        ? [pllStep.caseId, Math.round(pllStep.time || 0), pllStep.turns || 0]
        : null;
      const f = res.steps
        .filter(st => st.kind === 'slot' && st.done && !st.skipped && st.caseId != null)
        .map(st => [st.caseId, Math.round(st.time || 0), st.turns || 0]);
      return { o, p, f };
    }

const QUARTER_TURNS = ['U', "U'", 'R', "R'", 'F', "F'", 'D', "D'", 'L', "L'", 'B', "B'"];
export function inferMissingMoves(startFacelets, targetFacelets, count) {
  if (count < 1 || count > 4) return null;
  // Longer searches stay limited to quarter turns to avoid blocking the UI.
  const candidates = count <= 2 ? ['U', 'R', 'F', 'D', 'L', 'B', 'M', 'E', 'S'].flatMap(face => [face, `${face}'`, `${face}2`]) : QUARTER_TURNS;
  const path = [];
  function search(facelets, depth) {
    if (depth === count) return facelets === targetFacelets ? [...path] : null;
    for (const move of candidates) {
      const previous = path[path.length - 1];
      if (previous && previous[0] === move[0] && previous !== move) continue;
      if (path.length > 1 && path.at(-1) === move && path.at(-2) === move) continue;
      path.push(move);
      const result = search(applyFaceletMove(facelets, move), depth + 1);
      path.pop();
      if (result) return result;
    }
    return null;
  }
  return search(startFacelets, 0);
}
export { OLL_SIG, PLL_SIG, SOLVED_FACELETS, applyFaceletMove, applyCubeRotation, analyzeSteps, extractSolveCases, computeMoveCount, classifyF2lPair, ollDigits, canonOll, pllPerm, canonPll };
