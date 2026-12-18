// The final adjustment belongs to PLL when a permutation was performed.
// On a PLL skip it belongs to OLL, leaving PLL as a zero-move stage.
export function combineLastLayerSteps(result) {
  if (!result?.steps) return result;
  const auf = result.steps.find(step => step.kind === 'auf' && step.done);
  const pll = result.steps.find(step => step.kind === 'pll' && step.done);
  const oll = result.steps.find(step => step.kind === 'oll' && step.done);
  const target = pll?.skipped && oll ? oll : pll;
  const steps = result.steps.filter(step => step.kind !== 'auf').map(step => {
    if (!auf || !target) return step;
    if (target === oll && step === pll) {
      return { ...step, moveStart: auf.moveEnd, moveEnd: auf.moveEnd, cum: auf.cum, turns: 0, time: 0, rec: 0, exe: 0, tps: 0 };
    }
    if (step !== target) return step;
    const time = (step.time ?? 0) + (auf.time ?? 0);
    const turns = (step.turns ?? 0) + (auf.turns ?? 0);
    return { ...step, moveEnd: auf.moveEnd ?? step.moveEnd, time, turns, rec: (step.rec ?? 0) + (auf.rec ?? 0), exe: (step.exe ?? 0) + (auf.exe ?? 0), cum: auf.cum ?? step.cum, tps: time > 0 ? turns / (time / 1000) : 0, skipped: Boolean(step.skipped && !turns), ...(step === oll && step.skipped && turns ? { chip: 'AUF' } : {}) };
  });
  return { ...result, steps };
}
