import { applyFaceletMove } from './cubeEngine.js';

// Xuanyi Geng, Guangzhou Grand Open 2026, 2.51 s.
// https://reco.nz/solve/14240
// The recording is expressed in a fixed view with white above, green in
// front and yellow below. The wide turn is shown in that same reference
// frame. Times within each published phase split are evenly spaced.
export const launchStart = 'DDLDULURUBDFBRLLLDLFRRFURBDFRFDDFBLBFRBULUDBUUFRUBFRBL';
const moves = "R' B' F2 D' F2 U' F2 D F' D' U' F' D' F B' D' B F' D F D F' D2 F D F U F' D2 F U' F'".split(' ');
const phases = [[11, 870], [3, 190], [3, 170], [15, 1280]];
// CSS coordinates point down on Y. Express the animation in that frame
// so the moving stickers meet the next saved position at the turn boundary.
const clockwiseDegrees = { U: -90, R: 90, F: 90, D: 90, L: -90, B: -90 };

export const launchReplay = (() => {
  let facelets = launchStart, index = 0, endMs = 0;
  return phases.flatMap(([count, ms]) => Array.from({ length: count }, () => {
    const move = moves[index++];
    const turns = move.endsWith('2') ? 2 : move.endsWith("'") ? -1 : 1;
    const rotationDegrees = clockwiseDegrees[move[0]] * turns;
    const durationMs = ms / count;
    const before = facelets;
    facelets = applyFaceletMove(before, move);
    endMs += durationMs;
    return { move, before, after: facelets, rotationDegrees, durationMs, endMs };
  }));
})();

export const launchDuration = Math.round(launchReplay.at(-1).endMs);
