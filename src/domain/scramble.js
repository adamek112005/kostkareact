import { applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';

let prepared;
export function scrambleState(scramble) {
  return scramble.trim().split(/\s+/).filter(Boolean).reduce(applyFaceletMove, SOLVED_FACELETS);
}

const AXES = [['U', 'D', 'E'], ['R', 'L', 'M'], ['F', 'B', 'S']];
const WIDE_PARTS = { r: [['R', 1], ['M', 3]], l: [['L', 1], ['M', 1]], u: [['U', 1], ['E', 3]], d: [['D', 1], ['E', 1]], f: [['F', 1], ['S', 1]], b: [['B', 1], ['S', 3]] };
const parse = token => ({ face: token[0], turns: token.endsWith('2') ? 2 : token.endsWith("'") ? 3 : 1 });
const groupFor = axis => ({ axis, turns: Object.fromEntries(AXES[axis].map(face => [face, 0])) });
const sameGroup = (a, b) => a && b && a.axis === b.axis && AXES[a.axis].every(face => a.turns[face] === b.turns[face]);
function addTurn(group, face, turns) {
  for (const [part, direction] of WIDE_PARTS[face] || [[face,1]]) {
    group.turns[part] = (group.turns[part] + direction * turns) % 4;
  }
}

export function createScrambleTracker(scramble) {
  const tokens = scramble.trim().split(/\s+/).filter(token => /^[URFDLBMESurfdlb](?:2|')?$/.test(token));
  const groups = [], tokenGroups = [];
  for (const token of tokens) {
    const { face, turns } = parse(token);
    const axis = AXES.findIndex(faces => faces.includes(face.toUpperCase()));
    if (!groups.length || groups.at(-1).axis !== axis) groups.push(groupFor(axis));
    const group = groups.at(-1);
    addTurn(group, face, turns);
    tokenGroups.push(groups.length - 1);
  }
  const prefixes = [SOLVED_FACELETS];
  let facelets = SOLVED_FACELETS;
  groups.forEach((group, index) => {
    tokens.forEach((token, tokenIndex) => { if (tokenGroups[tokenIndex] === index) facelets = applyFaceletMove(facelets, token); });
    prefixes.push(facelets);
  });
  return { tokens, groups, tokenGroups, prefixes, performed: [] };
}

export function advanceScrambleTracker(tracker, move, facelets) {
  const { face, turns } = parse(move);
  const parts = WIDE_PARTS[face] || [[face, 1]];
  const axis = AXES.findIndex(faces => faces.includes(parts[0][0]));
  if (axis < 0) return tracker;
  const performed = tracker.performed.map(group => ({ ...group, turns: { ...group.turns } }));
  if (!performed.length || performed.at(-1).axis !== axis) performed.push(groupFor(axis));
  const group = performed.at(-1);
  addTurn(group, face, turns);
  if (AXES[axis].every(name => group.turns[name] === 0)) performed.pop();
  for (let i = tracker.prefixes.length - 1; i >= 0; i--) {
    if (facelets === tracker.prefixes[i]) return { ...tracker, performed: tracker.groups.slice(0, i).map(item => ({ ...item, turns: { ...item.turns } })) };
  }
  return { ...tracker, performed };
}

export function describeScramble(tracker) {
  if (!tracker) return { tokens: [], undo: [], complete: false };
  const { groups, performed, tokenGroups, tokens } = tracker;
  let matched = 0;
  while (matched < performed.length && matched < groups.length && sameGroup(performed[matched], groups[matched])) matched++;
  const rest = performed.slice(matched);
  const partial = rest.length === 1 && matched < groups.length && rest[0].axis === groups[matched].axis &&
    AXES[rest[0].axis].every(face => {
      const actual = rest[0].turns[face], expected = groups[matched].turns[face];
      return actual === 0 || expected !== 0;
    });
  const wrong = rest.length > 0 && !partial;
  const undo = [];
  if (wrong) for (let i = rest.length - 1; i >= 0; i--) {
    const group = rest[i];
    const expected = i === 0 && matched < groups.length && group.axis === groups[matched].axis ? groups[matched] : null;
    for (const face of AXES[group.axis]) {
      const turns = group.turns[face];
      if (!turns) continue;
      // Opposite faces commute: retain progress on expected faces while
      // undoing extra faces. Remaining turns are shown in the scramble.
      const target = expected?.turns[face] ?? 0;
      if (target !== 0) continue;
      undo.push(face + (turns === 1 ? "'" : turns === 2 ? '2' : ''));
    }
  }
  return { complete: matched === groups.length && rest.length === 0, wrong, undo,
    tokens: tokens.map((token, index) => {
      const group = tokenGroups[index], face = parse(token).face.toUpperCase();
      if (group < matched || (group === matched && rest.length === 1 && rest[0].axis === groups[matched]?.axis && rest[0].turns[face] === groups[matched].turns[face] && groups[matched].turns[face] > 0)) return { token, status: 'done' };
      if (group === matched && partial && rest[0].turns[face] !== 0) {
        const remaining = (groups[matched].turns[face] - rest[0].turns[face] + 4) % 4;
        return { token, displayToken: token[0] + (remaining === 2 ? '2' : remaining === 3 ? "'" : ''), status: 'partial' };
      }
      return { token, status: group === matched ? 'current' : 'pending' };
    }) };
}

function fallbackScramble() {
  const axes = [['U', 'D'], ['R', 'L'], ['F', 'B']];
  const modifiers = ['', "'", '2'];
  const moves = [];
  let previous = -1;
  for (let i = 0; i < 20; i++) {
    let axis;
    do { axis = Math.floor(Math.random() * 3); } while (axis === previous);
    previous = axis;
    moves.push(axes[axis][Math.floor(Math.random() * 2)] + modifiers[Math.floor(Math.random() * 3)]);
  }
  return moves.join(' ');
}

async function createScramble() {
  let timeout;
  try {
    const module = await import('cubing/scramble');
    return await Promise.race([
      module.randomScrambleForEvent('333').then(scramble => scramble.toString()),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Scramble request timed out')), 4000); }),
    ]);
  } catch { return fallbackScramble(); }
  finally { clearTimeout(timeout); }
}

export async function generateScramble() {
  if (typeof Worker === 'undefined') return fallbackScramble();
  const next = prepared ?? createScramble();
  prepared = null;
  const result = await next;
  prepared ??= createScramble();
  return result;
}
