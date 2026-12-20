// Shared by the stage chart and solve breakdown, so the two views stay in sync.
export const STAGE_COLORS = Object.freeze({
  cross: 'var(--stage-cross, #ffffff)',
  f2l: 'var(--stage-f2l, #a855f7)',
  oll: 'var(--stage-oll, #fff04a)',
  pll: 'var(--stage-pll, #ff4159)',
});

const colors = { white: '#f8fafc', yellow: '#facc15', red: '#ef4444', orange: '#f97316', green: '#22c55e', blue: '#3b82f6' };
const faceColors = { U: colors.white, D: colors.yellow, R: colors.red, L: colors.orange, F: colors.green, B: colors.blue };

export function colorFor(step, index) {
  if (step.kind === 'cross') return STAGE_COLORS.cross;
  if (step.kind === 'fullF2l') return STAGE_COLORS.f2l;
  if (step.kind === 'slot') return faceColors[step.colors?.[0]] || ['#ef4444', '#22c55e', '#3b82f6', '#f97316'][index - 2];
  return step.kind === 'oll' ? STAGE_COLORS.oll : STAGE_COLORS.pll;
}
