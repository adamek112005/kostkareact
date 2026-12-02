import { applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';

const SCRAMBLE_URL = 'https://esm.sh/cubing@0.52.2/scramble';
export function scrambleState(scramble) {
  return scramble.trim().split(/\s+/).filter(Boolean).reduce(applyFaceletMove, SOLVED_FACELETS);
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

export async function generateScramble() {
  try {
    const module = await import(/* @vite-ignore */ SCRAMBLE_URL);
    return (await module.randomScrambleForEvent('333')).toString();
  } catch { return fallbackScramble(); }
}
