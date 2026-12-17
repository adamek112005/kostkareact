import { F2L_CASES } from './algorithms.js';
import { SOLVED_FACELETS } from './cubeEngine.js';
    const VISUALCUBE_BASE = 'https://visualcube.api.cubing.net/visualcube.php';
    const USE_API_IMAGES = true;
    const VISUALCUBE_URL_CACHE = new Map();
    const NET_COLORS = {
      U: '#f8fafc',
      R: '#ef4444',
      F: '#22c55e',
      D: '#facc15',
      L: '#f97316',
      B: '#3b82f6'
    };
    const OLL_SIG = {'11211121':1,'11112121':2,'01212121':3,'01111111':4,'00212120':5,'00111110':6,'00202121':7,'01111010':8,'01101011':9,'01202021':10,'01212020':11,'00101111':12,'00212021':13,'01101110':14,'01202120':15,'00111011':16,'01110121':17,'01012111':18,'01011121':19,'01010101':20,'10201020':21,'10102020':22,'00002010':23,'00001020':24,'00100020':25,'00101010':26,'00202020':27,'00000101':28,'01011020':29,'00102101':30,'00011120':31,'00001121':32,'00011021':33,'00112001':34,'00110120':35,'00100121':36,'00210110':37,'00200111':38,'00110021':39,'01100120':40,'00201101':41,'01012010':42,'00012110':43,'00002111':44,'00012011':45,'00211001':46,'11112020':47,'10112120':48,'10102121':49,'10202111':50,'10212011':51,'10112021':52,'10211120':53,'10201121':54,'10211021':55,'11201120':56,'00010001':57};
    const PLL_SIG = {'01436527':'Aa','01632547':'Ab','03654721':'E','01276543':'F','01476325':'Ga','01652743':'Gb','03472165':'Gc','05276341':'Gd','05274163':'H','01256347':'Ja','01236745':'Jb','01674523':'Na','05634127':'Nb','03216547':'Ra','01432765':'Rb','01472563':'T','01274365':'Ua','01254763':'Ub','01654327':'V','01634725':'Y','03214765':'Z'};
    const OLL_NUM_TO_SIG = Object.fromEntries(Object.entries(OLL_SIG).map(([sig, num]) => [num, sig]));
    const PLL_NAME_TO_SIG = Object.fromEntries(Object.entries(PLL_SIG).map(([sig, name]) => [name, sig]));
    // Positions are aligned with the existing VisualCube case image, including
    // the final U-layer alignment for Ra and Jb. Other PLL diagrams are unchanged.
    const PLL_IMAGE_ARROWS = {
      Y: 'U0U8,U1U3,U8U0,U3U1',
      Ra: 'U1U3,U2U8,U8U2,U3U1',
      Ja: 'U1U5,U2U8,U5U1,U8U2',
      Jb: 'U2U8,U5U7,U8U2,U7U5',
      F: 'U1U7,U2U8,U8U2,U7U1',
      Aa: 'U0U2,U2U8,U8U0',
      Ab: 'U0U8,U2U0,U8U2',
    };
    const ALL_EDGES = [
      [1, 46], [5, 10], [7, 19], [3, 37],
      [28, 25], [32, 16], [34, 52], [30, 43],
      [21, 41], [23, 12], [14, 48], [39, 50]
    ];
    // Extended geometric move engine used strictly by algorithm verification and self-tests.
    const VERIFY_ENGINE = (() => {
      const faces = ['U', 'R', 'F', 'D', 'L', 'B'];
      const stickers = [];
      for (const f of faces) {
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

      const rotU = ([x, y, z]) => [-z, y, x];
      const rotD = ([x, y, z]) => [z, y, -x];
      const rotR = ([x, y, z]) => [x, z, -y];
      const rotL = ([x, y, z]) => [x, -z, y];
      const rotF = ([x, y, z]) => [y, -x, z];
      const rotB = ([x, y, z]) => [-y, x, z];

      const specs = {
        U: { pred: ([, y]) => y === 1, rot: rotU },
        D: { pred: ([, y]) => y === -1, rot: rotD },
        R: { pred: ([x]) => x === 1, rot: rotR },
        L: { pred: ([x]) => x === -1, rot: rotL },
        F: { pred: ([, , z]) => z === 1, rot: rotF },
        B: { pred: ([, , z]) => z === -1, rot: rotB },
        u: { pred: ([, y]) => y >= 0, rot: rotU },
        d: { pred: ([, y]) => y <= 0, rot: rotD },
        r: { pred: ([x]) => x >= 0, rot: rotR },
        l: { pred: ([x]) => x <= 0, rot: rotL },
        f: { pred: ([, , z]) => z >= 0, rot: rotF },
        b: { pred: ([, , z]) => z <= 0, rot: rotB },
        M: { pred: ([x]) => x === 0, rot: rotL },
        E: { pred: ([, y]) => y === 0, rot: rotD },
        S: { pred: ([, , z]) => z === 0, rot: rotF },
        x: { pred: () => true, rot: rotR },
        y: { pred: () => true, rot: rotU },
        z: { pred: () => true, rot: rotF }
      };

      const perms = {};
      for (const [sym, { pred, rot }] of Object.entries(specs)) {
        const q1 = new Array(54);
        for (let i = 0; i < 54; i++) {
          const { p, n } = stickers[i];
          q1[i] = pred(p) ? lookup.get(key(rot(p), rot(n))) : i;
        }
        const q2 = q1.map((_, i) => q1[q1[i]]);
        const q3 = q1.map((_, i) => q1[q2[i]]);
        perms[sym] = [null, q1, q2, q3];
      }

      const applyPerm = (f, perm) => {
        const out = new Array(54);
        for (let i = 0; i < 54; i++) out[perm[i]] = f[i];
        return out.join('');
      };

      const rot24 = [];
      const topSeqs = [[], [['x', 1]], [['x', 2]], [['x', 3]], [['z', 1]], [['z', 3]]];
      const idxArr = [...Array(54).keys()];
      const stepIdx = (arr, perm) => arr.map((_, i) => arr[perm[i]]);
      for (const seq of topSeqs) {
        for (let yq = 0; yq < 4; yq++) {
          let cur = idxArr;
          for (const [s, q] of seq) cur = stepIdx(cur, perms[s][q]);
          if (yq > 0) cur = stepIdx(cur, perms.y[yq]);
          rot24.push(cur);
        }
      }

      function parseAlg(algStr) {
        if (!algStr || typeof algStr !== 'string') return null;
        const cleaned = algStr.replace(/[()]/g, ' ').trim();
        if (!cleaned) return null;
        const tokens = cleaned.split(/\s+/);
        const moves = [];
        for (const tok of tokens) {
          const m = tok.match(/^([URFDLB]w|[URFDLBurfdlbMESxyz])(2'|2|')?$/);
          if (!m) return null;
          const raw = m[1];
          const sym = raw.length === 2 ? raw[0].toLowerCase() : raw;
          const mod = m[2] || '';
          const q = (mod === '2' || mod === "2'") ? 2 : (mod === "'" ? 3 : 1);
          moves.push({ sym, q });
        }
        return moves;
      }

      function applyInverseAndRecenter(moves) {
        let f = SOLVED_FACELETS;
        for (let i = moves.length - 1; i >= 0; i--) {
          const { sym, q } = moves[i];
          f = applyPerm(f, perms[sym][(4 - q) % 4]);
        }
        for (const rPerm of rot24) {
          const rf = applyPerm(f, rPerm);
          if (rf[4] === 'U' && rf[13] === 'R' && rf[22] === 'F' && rf[31] === 'D' && rf[40] === 'L' && rf[49] === 'B') {
            return rf;
          }
        }
        return null;
      }

      return { parseAlg, applyInverseAndRecenter };
    })();

    const RING_RC = [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2], [2, 1], [2, 0], [1, 0]];
    const PLL_HOME_BARS = [
      ['#f97316', '#3b82f6'],
      ['#3b82f6'],
      ['#3b82f6', '#ef4444'],
      ['#ef4444'],
      ['#ef4444', '#22c55e'],
      ['#22c55e'],
      ['#22c55e', '#f97316'],
      ['#f97316']
    ];

    function buildTopDiagramSvg(cells, bars, arrows, size) {
      const m = 4, barT = 6.5, gap = 2.5, g0 = m + barT + gap, gSize = 100 - 2 * g0;
      const step = gSize / 3, cellGap = 2, cellSize = step - cellGap;
      const cellX = c => g0 + c * step + cellGap / 2;
      const cellY = r => g0 + r * step + cellGap / 2;
      const parts = [
        `<svg width="${size}" height="${size}" viewBox="0 0 100 100" style="display:block;flex-shrink:0;">`,
        `<rect x="${g0 - 1}" y="${g0 - 1}" width="${gSize + 2}" height="${gSize + 2}" rx="4" fill="var(--border)"/>`
      ];

      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const fill = cells[r * 3 + c] || '#334155';
          parts.push(`<rect x="${cellX(c).toFixed(2)}" y="${cellY(r).toFixed(2)}" width="${cellSize.toFixed(2)}" height="${cellSize.toFixed(2)}" rx="2.5" fill="${fill}"/>`);
        }
      }

      for (let c = 0; c < 3; c++) {
        const x = cellX(c).toFixed(2), w = cellSize.toFixed(2);
        parts.push(`<rect x="${x}" y="${m}" width="${w}" height="${barT}" rx="2" fill="${bars.top[c] || 'var(--border)'}"/>`);
        parts.push(`<rect x="${x}" y="${(100 - m - barT).toFixed(2)}" width="${w}" height="${barT}" rx="2" fill="${bars.bottom[c] || 'var(--border)'}"/>`);
      }
      for (let r = 0; r < 3; r++) {
        const y = cellY(r).toFixed(2), h = cellSize.toFixed(2);
        parts.push(`<rect x="${m}" y="${y}" width="${barT}" height="${h}" rx="2" fill="${bars.left[r] || 'var(--border)'}"/>`);
        parts.push(`<rect x="${(100 - m - barT).toFixed(2)}" y="${y}" width="${barT}" height="${h}" rx="2" fill="${bars.right[r] || 'var(--border)'}"/>`);
      }

      for (const a of arrows) {
        const [r1, c1] = RING_RC[a.from];
        const [r2, c2] = RING_RC[a.to];
        const x1 = cellX(c1) + cellSize / 2, y1 = cellY(r1) + cellSize / 2;
        const x2 = cellX(c2) + cellSize / 2, y2 = cellY(r2) + cellSize / 2;
        const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
        if (len < 1) continue;
        const ux = dx / len, uy = dy / len;
        const trim = 4.2, headLen = 5.4, headHalf = 3.1;
        const sx = x1 + ux * trim, sy = y1 + uy * trim;
        const ex = x2 - ux * trim, ey = y2 - uy * trim;
        const lsx = a.bi ? (sx + ux * (headLen - 1.5)) : sx;
        const lsy = a.bi ? (sy + uy * (headLen - 1.5)) : sy;
        const lex = ex - ux * (headLen - 1.5);
        const ley = ey - uy * (headLen - 1.5);
        parts.push(`<line x1="${lsx.toFixed(2)}" y1="${lsy.toFixed(2)}" x2="${lex.toFixed(2)}" y2="${ley.toFixed(2)}" stroke="#0f172a" stroke-width="2.2" stroke-linecap="round"/>`);
        const bx = ex - ux * headLen, by = ey - uy * headLen;
        const p1 = `${ex.toFixed(2)},${ey.toFixed(2)}`;
        const p2 = `${(bx - uy * headHalf).toFixed(2)},${(by + ux * headHalf).toFixed(2)}`;
        const p3 = `${(bx + uy * headHalf).toFixed(2)},${(by - ux * headHalf).toFixed(2)}`;
        parts.push(`<polygon points="${p1} ${p2} ${p3}" fill="#0f172a"/>`);
        if (a.bi) {
          const sbx = sx + ux * headLen, sby = sy + uy * headLen;
          const sp1 = `${sx.toFixed(2)},${sy.toFixed(2)}`;
          const sp2 = `${(sbx - uy * headHalf).toFixed(2)},${(sby + ux * headHalf).toFixed(2)}`;
          const sp3 = `${(sbx + uy * headHalf).toFixed(2)},${(sby - ux * headHalf).toFixed(2)}`;
          parts.push(`<polygon points="${sp1} ${sp2} ${sp3}" fill="#0f172a"/>`);
        }
      }

      parts.push('</svg>');
      return parts.join('');
    }

    function buildVisualCubeUrl(set, alg, size, caseId) {
      const key = `${set}|${caseId || ''}|${size}|${alg}`;
      if (VISUALCUBE_URL_CACHE.has(key)) return VISUALCUBE_URL_CACHE.get(key);
      const normalized = String(alg || '').trim().replace(/\s+/g, ' ').replace(/2'/g, '2');
      const params = new URLSearchParams({ fmt: 'svg', size: String(size), bg: 't', case: normalized });
      if (set === 'OLL') { params.set('stage', 'oll'); params.set('view', 'plan'); }
      else if (set === 'PLL') {
        params.set('stage', 'pll'); params.set('view', 'plan');
        const sig = PLL_NAME_TO_SIG[caseId];
        if (caseId === 'E') {
          params.set('arw', 'U0U6,U6U0,U2U8,U8U2');
          params.set('ac', 'grey');
        } else if (PLL_IMAGE_ARROWS[caseId]) {
          params.set('arw', PLL_IMAGE_ARROWS[caseId]);
        } else if (sig && !String(caseId || '').startsWith('G')) {
          const topPos = [0, 1, 2, 5, 8, 7, 6, 3];
          const arrows = [];
          for (let i = 0; i < 8; i++) {
            const j = Number(sig[i]);
            if (j !== i) arrows.push('U' + topPos[i] + 'U' + topPos[j]);
          }
          if (arrows.length) params.set('arw', arrows.join(','));
        }
      }
      else if (set === 'F2L') {
        params.set('stage', 'f2l');
        params.set('sch', 'yrbwrb');
      }
      const url = VISUALCUBE_BASE + '?' + [...params.entries()].map(([k, v]) => k + '=' + encodeURIComponent(v).replace(/'/g, '%27')).join('&');
      VISUALCUBE_URL_CACHE.set(key, url);
      return url;
    }
    function renderOllSvg(ollId, size = 64) {
      const sig = OLL_NUM_TO_SIG[ollId] || '00000000';
      const cells = new Array(9).fill('#334155');
      cells[4] = '#facc15';
      const bars = { top: [null, null, null], right: [null, null, null], bottom: [null, null, null], left: [null, null, null] };
      const setBar = (pos, slot, color) => {
        if (pos === 0) { if (slot === 0) bars.left[0] = color; else bars.top[0] = color; }
        else if (pos === 1) bars.top[1] = color;
        else if (pos === 2) { if (slot === 0) bars.top[2] = color; else bars.right[0] = color; }
        else if (pos === 3) bars.right[1] = color;
        else if (pos === 4) { if (slot === 0) bars.right[2] = color; else bars.bottom[2] = color; }
        else if (pos === 5) bars.bottom[1] = color;
        else if (pos === 6) { if (slot === 0) bars.bottom[0] = color; else bars.left[2] = color; }
        else if (pos === 7) bars.left[1] = color;
      };
      for (let i = 0; i < 8; i++) {
        const d = sig[i];
        const [r, c] = RING_RC[i];
        if (d === '0') {
          cells[r * 3 + c] = '#facc15';
        } else if (i % 2 === 1) {
          setBar(i, 0, '#facc15');
        } else {
          setBar(i, d === '1' ? 0 : 1, '#facc15');
        }
      }
      return buildTopDiagramSvg(cells, bars, [], size);
    }

    function renderPllSvg(pllName, size = 64) {
      const sig = PLL_NAME_TO_SIG[pllName] || '01234567';
      const cells = new Array(9).fill('#facc15');
      const bars = { top: [null, null, null], right: [null, null, null], bottom: [null, null, null], left: [null, null, null] };
      const arrows = [];
      for (let i = 0; i < 8; i++) {
        const j = Number(sig[i]);
        const cols = PLL_HOME_BARS[j] || [];
        if (i === 0) { bars.left[0] = cols[0]; bars.top[0] = cols[1]; }
        else if (i === 1) { bars.top[1] = cols[0]; }
        else if (i === 2) { bars.top[2] = cols[0]; bars.right[0] = cols[1]; }
        else if (i === 3) { bars.right[1] = cols[0]; }
        else if (i === 4) { bars.right[2] = cols[0]; bars.bottom[2] = cols[1]; }
        else if (i === 5) { bars.bottom[1] = cols[0]; }
        else if (i === 6) { bars.bottom[0] = cols[0]; bars.left[2] = cols[1]; }
        else if (i === 7) { bars.left[1] = cols[0]; }

        if (j !== i) {
          const isSwap = Number(sig[j]) === i;
          if (!isSwap || i < j) {
            arrows.push({ from: i, to: j, bi: isSwap });
          }
        }
      }
      return buildTopDiagramSvg(cells, bars, arrows, size);
    }

    const TOP_LAYER_STICKERS = new Set([0,1,2,3,4,5,6,7,8,9,10,11,18,19,20,36,37,38,45,46,47]);
    const CUBE_CORNERS = [[0,36,47],[2,45,11],[8,9,20],[6,18,38],[27,44,24],[29,26,15],[35,17,51],[33,53,42]];
    const F2L_TARGET_SLOT = new Set([29,26,15,23,12]);

    function f2lCaseData(caseObj) {
      const source = caseObj.setup
        ? caseObj.setup.trim().split(/\s+/).reverse().map(move => move.endsWith('2') ? move : move.endsWith("'") ? move.slice(0, -1) : `${move}'`).join(' ')
        : caseObj.algs[0];
      const parsed = VERIFY_ENGINE.parseAlg(source);
      const f = parsed ? (VERIFY_ENGINE.applyInverseAndRecenter(parsed) || SOLVED_FACELETS) : SOLVED_FACELETS;
      const pairStickers = new Set();
      for (const corner of CUBE_CORNERS) {
        if (corner.map(i => f[i]).sort().join('') === 'DFR') {
          corner.forEach(i => pairStickers.add(i));
          break;
        }
      }
      for (const edge of ALL_EDGES) {
        if (edge.map(i => f[i]).sort().join('') === 'FR') {
          edge.forEach(i => pairStickers.add(i));
          break;
        }
      }
      return { f, pairStickers };
    }

    function yellowCubieStickers(f) {
      const hidden = new Set([4,13,22,31,40,49].filter(index => f[index] === 'U'));
      for (const piece of [...CUBE_CORNERS, ...ALL_EDGES]) {
        if (piece.some(index => f[index] === 'U')) piece.forEach(index => hidden.add(index));
      }
      return hidden;
    }

    // Hide all faces of pieces containing yellow, preserving all other pieces.
    function getF2lCaseFacelets(caseObj) {
      const { f } = f2lCaseData(caseObj);
      const hidden = yellowCubieStickers(f);
      const palette = { D: 'U', F: 'B', B: 'F', R: 'R', L: 'L' };
      return [...f].map((sticker, index) => hidden.has(index) ? '?' : palette[sticker] || '?').join('');
    }

    function renderF2lDiagramSvg(caseId, size = 64, suppliedCase = null) {
      const caseObj = suppliedCase || F2L_CASES.find(c => c.id === caseId) || F2L_CASES[4];
      const { f, pairStickers } = f2lCaseData(caseObj);
      const hidden = caseObj.advanced ? yellowCubieStickers(f) : null;
      const advancedColors = { U: '#facc15', D: '#f8fafc', F: '#3b82f6', R: '#ef4444', B: '#22c55e', L: '#f97316' };
      const colors = caseObj.setup ? advancedColors : NET_COLORS;
      const colorAt = idx => {
        if (!caseObj.advanced) {
          if (pairStickers.has(idx)) return colors[f[idx]];
          if (TOP_LAYER_STICKERS.has(idx) || (caseObj.setup && F2L_TARGET_SLOT.has(idx))) return '#334155';
          return caseObj.setup ? colors['URFDLB'[Math.floor(idx / 9)]] : colors[f[idx]];
        }
        const sticker = hidden.has(idx) ? null : f[idx];
        return sticker ? colors[sticker] : '#334155';
      };
      const s = 40, dx = s * Math.cos(Math.PI / 6) / 3, dy = s * Math.sin(Math.PI / 6) / 3, dz = s / 3;
      const pt = (x, y) => `${x.toFixed(2)},${y.toFixed(2)}`;
      const poly = (pts, fill) => `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="#0f172a" stroke-width="1.4" stroke-linejoin="round"/>`;
      const parts = [`<svg width="${size}" height="${size}" viewBox="0 0 100 100" style="display:block;flex-shrink:0;">`];

      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const uPt = (rr, cc) => pt(50 + (cc - rr) * dx, 10 + (cc + rr) * dy);
          parts.push(poly([uPt(r, c), uPt(r, c + 1), uPt(r + 1, c + 1), uPt(r + 1, c)], colorAt(r * 3 + c)));
        }
      }
      const f0x = 50 - 3 * dx, f0y = 50 - 3 * dy;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const fPt = (rr, cc) => pt(f0x + cc * dx, f0y + cc * dy + rr * dz);
          parts.push(poly([fPt(r, c), fPt(r, c + 1), fPt(r + 1, c + 1), fPt(r + 1, c)], colorAt(18 + r * 3 + c)));
        }
      }
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const rPt = (rr, cc) => pt(50 + cc * dx, 50 - cc * dy + rr * dz);
          parts.push(poly([rPt(r, c), rPt(r, c + 1), rPt(r + 1, c + 1), rPt(r + 1, c)], colorAt(9 + r * 3 + c)));
        }
      }

      parts.push('</svg>');
      return parts.join('');
    }
export { buildVisualCubeUrl, renderOllSvg, renderPllSvg, renderF2lDiagramSvg, getF2lCaseFacelets, VERIFY_ENGINE };
