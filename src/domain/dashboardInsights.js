export function dashboardInsights(solves, metrics) {
  const cases = { OLL: new Map(), PLL: new Map() };
  const personal = {};
  function record(key, value, id, higher = false) {
    if (!Number.isFinite(value) || value <= 0) return;
    if (!personal[key] || (higher ? value > personal[key].value : value < personal[key].value))
      personal[key] = { value, id };
  }
  solves.forEach((s,i) => {
    if (s.dnf || s.manual || s.unverifiedTime) return;
    const metric = metrics[i];
    const reliable = !s.timingApproximate && !(Array.isArray(s.moves) && s.moves.some(m => m?.approximate));
    if (reliable && metric.stages?.length) {
      record('TPS',metric.tps,s.id,true);
      record('Moves',Number(s.count),s.id);
      record('Fluency',metric.fluency,s.id,true);
      for (const step of metric.stages) record(step.kind,step.time/1000,s.id);
    }
    for (const set of ['OLL','PLL']) {
      const stage = metric.stages?.find(step => step.kind === set.toLowerCase());
      const id = stage?.caseId ?? s.cases?.[set === 'OLL' ? 'o' : 'p']?.[0];
      if (id == null || id === 'skip') continue;
      const key = String(id);
      const row = cases[set].get(key) || { set, id:key, count:0, time:0, rec:0 };
      if (stage && reliable) {
        row.count++;
        row.time += stage.time;
        row.rec += stage.rec;
      }
      cases[set].set(key,row);
    }
  });
  return { personal, cases: [...cases.OLL.values(), ...cases.PLL.values()] };
}
