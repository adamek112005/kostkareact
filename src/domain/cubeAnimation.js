import { areMovesNearlySimultaneous } from './sliceInference.js';

// Positions use the cube engine's coordinates, angles use CSS (Y points down).
const turns = {
  U: ['Y', 1, -1], D: ['Y', -1, 1], E: ['Y', 0, 1], y: ['Y', 0, -1],
  R: ['X', 1, 1], L: ['X', -1, -1], M: ['X', 0, -1], x: ['X', 0, 1],
  F: ['Z', 1, 1], B: ['Z', -1, -1], S: ['Z', 0, 1], z: ['Z', 0, 1],
};

export function animationQuarterTurns(move, physicalMoves) {
  const count = Number(move.match(/([234])'?$/)?.[1] || 1);
  const direction = move.endsWith("'") ? -1 : 1;
  const repeated = physicalMoves?.length > 1 && physicalMoves.every(item => item === move);
  return count * direction * (repeated ? physicalMoves.length : 1);
}

function describe(move) {
  const match = /^([URFDLB]w|[URFDLBurfdlbMESxyz])([1234])?(')?$/.exec(move);
  if (!match) return null;
  const symbol = match[1];
  const wide = symbol.length === 2 || 'urfdlb'.includes(symbol);
  const [axis, layer, direction] = turns[wide ? symbol[0].toUpperCase() : symbol];
  const layers = 'xyz'.includes(symbol) ? [-1, 0, 1] : wide ? [0, layer] : [layer];
  return { axis, layers, angle: 90 * direction * animationQuarterTurns(move) };
}

// A replay label may be inferred in a different frame. Only physical moves
// describe the actual transition between the two stored sticker snapshots.
export function planTurn(event) {
  const moves = event.physicalMoves?.length ? event.physicalMoves : [event.move];
  const angles = [0, 0, 0];
  let axis;
  for (const move of moves) {
    const part = describe(move);
    if (!part || (axis && axis !== part.axis)) return null;
    axis = part.axis;
    for (const layer of part.layers) angles[layer + 1] += event.reverse ? -part.angle : part.angle;
  }
  return { axis, angles, index: 'XYZ'.indexOf(axis) };
}

export function replayEvent(step, durationMs, reverse = false) {
  return {
    move: step.label, physicalMoves: step.physicalMoves, durationMs, reverse,
    before: reverse ? step.after : step.before,
    after: reverse ? step.before : step.after,
  };
}

// Batch only adjacent live notifications waiting for the same paint.
// Never replace a recorded move, infer a new reference frame or merge replay steps.
export function combineLiveTurns(first, next) {
  if (!first || first.after !== next.before || first.physicalMoves || next.physicalMoves ||
      !areMovesNearlySimultaneous(first, next)) return null;
  const a = describe(first.move), b = describe(next.move);
  if (!a || !b || a.axis !== b.axis) return null;
  if (first.move !== next.move && a.layers.some(layer => b.layers.includes(layer))) return null;
  return { ...first, after: next.after, physicalMoves: [first.move, next.move] };
}

// Explicit intermediate keyframes preserve full rotations, even on engines
// that fall back to shortest-path matrix interpolation.
export function turnFrames(axis, degrees) {
  const count = Math.max(1, Math.ceil(Math.abs(degrees) / 90));
  return Array.from({ length: count + 1 }, (_, index) => ({
    transform: `rotate${axis}(${degrees * index / count}deg)`,
  }));
}
