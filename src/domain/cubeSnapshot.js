import { SOLVED_FACELETS } from './cubeEngine.js';

// Device snapshots use the fixed URFDLB reference frame. Reject partial,
// corrupt or impossible cubie arrangements before they reach the timer.
const corners = [[8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11], [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]];
const edges = [[5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14]];
const colours = indices => indices.map(index => SOLVED_FACELETS[index]);
const cornerColours = corners.map(colours);
const edgeColours = edges.map(colours);
const parity = values => values.reduce((total, value, index) => total + values.slice(index + 1).filter(other => value > other).length, 0) % 2;

export function isValidCubeSnapshot(facelets) {
  if (typeof facelets !== 'string' || !/^[URFDLB]{54}$/.test(facelets)) return false;
  if ('URFDLB'.split('').some((face, index) => facelets[index * 9 + 4] !== face || [...facelets].filter(value => value === face).length !== 9)) return false;
  const cp = [], ep = [];
  let cornerOrientation = 0, edgeOrientation = 0;
  for (const indices of corners) {
    const observed = indices.map(index => facelets[index]);
    const orientation = observed.findIndex(value => value === 'U' || value === 'D');
    if (orientation < 0) return false;
    const cubie = cornerColours.findIndex(home => home[1] === observed[(orientation + 1) % 3] && home[2] === observed[(orientation + 2) % 3] && home[0] === observed[orientation]);
    if (cubie < 0 || cp.includes(cubie)) return false;
    cp.push(cubie); cornerOrientation += orientation;
  }
  for (const indices of edges) {
    const observed = indices.map(index => facelets[index]);
    const cubie = edgeColours.findIndex(home => (home[0] === observed[0] && home[1] === observed[1]) || (home[0] === observed[1] && home[1] === observed[0]));
    if (cubie < 0 || ep.includes(cubie)) return false;
    ep.push(cubie); edgeOrientation += Number(edgeColours[cubie][0] !== observed[0]);
  }
  return cornerOrientation % 3 === 0 && edgeOrientation % 2 === 0 && parity(cp) === parity(ep);
}
