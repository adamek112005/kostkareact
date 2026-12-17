// The Bluetooth library uses an 8-bit rolling counter for recovered move history,
// including on devices that expose a wider hardware counter.
export function cubeSerial(value) {
  return Number.isInteger(value) && value >= 0 ? value % 256 : null;
}

export function compareCubeSerial(snapshot, lastMove) {
  const current = cubeSerial(snapshot), previous = cubeSerial(lastMove);
  if (current === null || previous === null) return 'unknown';
  const distance = (current - previous + 256) % 256;
  if (distance === 0) return 'same';
  return distance <= 128 ? 'ahead' : 'older';
}

// Some connections first emit an older counter followed by the same solved
// position with a much newer counter. Before any observed movement there is no
// solve or scramble progress to preserve, so use the newer baseline. Never do
// this for an active scramble, a changed position, or a small counter gap.
export function shouldRebaseInitialSerial(state, facelets, snapshotSerial, solvedFacelets) {
  if (state.phase !== 'scrambling' || state.needsReset || state.resetting ||
      state.facelets !== solvedFacelets || facelets !== solvedFacelets || state.lastMoveAt ||
      state.serials?.length || state.pendingMoves?.size || state.pendingMoves?.length ||
      !state.tracker || state.tracker.performed.length) return false;
  const previous = cubeSerial(state.lastSerial), snapshot = cubeSerial(snapshotSerial);
  if (previous === null || snapshot === null) return false;
  const distance = (snapshot - previous + 256) % 256;
  return distance > 16 && distance <= 128;
}
