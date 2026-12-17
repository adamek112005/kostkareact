export function reconstructionCopyText(scrambleValue, orientation, steps) {
  const scramble = typeof scrambleValue === 'string' ? scrambleValue.trim() : '';
  const moves = steps.length ? [...orientation, ...steps.map(step => step.label)].join(' ').trim() : '';
  const all = [scramble && `Scramble: ${scramble}`, moves && `Moves: ${moves}`].filter(Boolean).join('\n');
  return { scramble, moves, all };
}
