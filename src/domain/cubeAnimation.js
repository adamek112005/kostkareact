export function animationQuarterTurns(move, physicalMoves) {
  const count = Number(move.match(/([234])'?$/)?.[1] || 1);
  const direction = move.endsWith("'") ? -1 : 1;
  const repeated = physicalMoves?.length > 1 && physicalMoves.every(item => item === move);
  return count * direction * (repeated ? physicalMoves.length : 1);
}
