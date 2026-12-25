import { effectiveTime } from './statistics.js';

const STREAK_LENGTH = 3;
const MIN_BASELINE = 5;
const GOOD_TIME_RATIO = 0.95;

function validTime(solve) {
  const time = Number(solve?.time);
  return solve && !solve.unverifiedTime && !solve.dnf && Number.isFinite(time) && time > 0 ? effectiveTime(solve) : null;
}

export function solveReaction(solve, solves) {
  if (solve.dnf) return 'sad';
  const time = validTime(solve);
  if (time === null) return null;
  const index = solves.findIndex(previous => previous.id === solve.id);
  const older = index < 0 ? solves : solves.slice(index + 1);
  const recent = older.slice(0, STREAK_LENGTH - 1);
  const baseline = [];
  let best = Infinity;
  for (const [i, previous] of older.entries()) {
    const value = validTime(previous);
    if (value === null) continue;
    best = Math.min(best, value);
    if (i >= STREAK_LENGTH - 1 && baseline.length < 20) baseline.push(value);
  }
  if (Number.isFinite(best) && time < best) return 'excited';
  if (baseline.length < MIN_BASELINE) return 'happy';
  baseline.sort((a, b) => a - b);
  const middle = Math.floor(baseline.length / 2);
  const median = baseline.length % 2 ? baseline[middle] : (baseline[middle - 1] + baseline[middle]) / 2;
  const threshold = median * GOOD_TIME_RATIO;
  if (time > threshold) return 'happy';
  const streak = recent.length === STREAK_LENGTH - 1 && recent.every(solve => {
    const value = validTime(solve);
    return value !== null && value <= threshold;
  });
  return streak ? 'cool' : 'smile';
}

export function cubeMood({ status, phase, wrongScramble, resting, reaction, wasConnected }) {
  if (phase === 'running') return 'happy';
  // The manual timer can still show result reactions with Bluetooth off.
  if (status === 'disconnected') {
    if (reaction?.manual) return reaction.mood;
    return wasConnected ? 'sleeping' : 'happy';
  }
  if (wrongScramble) return 'confused';
  if (reaction) return reaction.mood;
  return resting ? 'eye-roll' : 'happy';
}
