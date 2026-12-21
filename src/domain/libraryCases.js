import { OLL_CASES, PLL_CASES, F2L_CASES } from './algorithms.js';
import { RECOMMENDED_ALGORITHMS, F2L_CASE_SETUPS } from './recommendedAlgorithms.js';
import { additionalAlgorithms } from './additionalAlgorithms.js';

// On a completed F2L, a setup yaw presents the same last-layer case as
// the corresponding U turn (up to final AUF for PLL). Keep the source
// notation for preference keys, diagram generation and physical replay.
export function caseNotation(alg) {
  const tokens = alg.trim().split(/\s+/);
  let turns = 0, index = 0;
  while (index < tokens.length && /^[Uy](?:[123])?'?$/.test(tokens[index])) {
    const move = tokens[index++];
    turns += (Number(move[1]) || 1) * (move.endsWith("'") ? -1 : 1);
  }
  const setup = ['', 'U', 'U2', "U'"][(turns % 4 + 4) % 4];
  return [setup, ...tokens.slice(index)].filter(Boolean).join(' ');
}

function recommendedCases(set, cases) {
  return cases.map(item => {
    const ranked = RECOMMENDED_ALGORITHMS[set][item.id] || [];
    const extra = additionalAlgorithms[set]?.[item.id] || [];
    const choices = [...ranked, ...extra.map(alg => ({ alg, count: null }))];
    return choices.length ? { ...item, diagramAlg: item.algs[0], algs: choices.map(choice => choice.alg), usage: choices.map(choice => choice.count), ...(set === 'F2L' ? { setup: F2L_CASE_SETUPS[item.id] } : {}) } : item;
  });
}
export const libraryCases = {
  OLL: recommendedCases('OLL', OLL_CASES),
  PLL: recommendedCases('PLL', PLL_CASES),
  F2L: recommendedCases('F2L', F2L_CASES),
};
