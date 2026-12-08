// Keep the full solve time and move count while presenting the last layer as one stage.
export function combineLastLayerSteps(result) {
  if (!result?.steps) return result;
  const auf = result.steps.find(step => step.kind === 'auf' && step.done);
  const steps = result.steps.filter(step => step.kind !== 'auf').map(step => {
    if (step.kind !== 'pll' || !auf || !step.done) return step;
    const time = (step.time ?? 0) + (auf.time ?? 0);
    const turns = (step.turns ?? 0) + (auf.turns ?? 0);
    return { ...step, moveEnd: auf.moveEnd ?? step.moveEnd, time, turns, rec: (step.rec ?? 0) + (auf.rec ?? 0), exe: (step.exe ?? 0) + (auf.exe ?? 0), cum: auf.cum ?? step.cum, tps: time > 0 ? turns / (time / 1000) : 0, skipped: Boolean(step.skipped && !turns) };
  });
  return { ...result, steps };
}
