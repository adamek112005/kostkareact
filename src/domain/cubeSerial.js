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
