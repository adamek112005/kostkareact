import { OLL_CASES, PLL_CASES, F2L_CASES } from './algorithms.js';
import { RECOMMENDED_ALGORITHMS, F2L_CASE_SETUPS } from './recommendedAlgorithms.js';
import { additionalAlgorithms } from './additionalAlgorithms.js';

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
