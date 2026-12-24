export const faceKeys = ['U','R','F','D','L','B'];
export const movePads = {
  Faces: faceKeys,
  Wide: faceKeys.map(face => face + 'w'),
  'MES / xyz': ['M','E','S','x','y','z'],
};

export const cleanMoves = text => text.replace(/[’‘′\x60]/g, "'");
export const tokensOf = text => text.trim().split(/\s+/).filter(Boolean);

export function scrambleKeyError(text) {
  const index = tokensOf(cleanMoves(text)).findIndex(token => !/^[URFDLB][123]?'?$/.test(token));
  return index < 0 ? '' : 'Move ' + (index + 1) + ' must be a basic face turn (U, R, F, D, L or B).';
}

export function changeMoves(text, selected, key) {
  const moves = tokensOf(text);
  const target = selected ?? moves.length - 1;
  if (key === 'clear') return { text:'', selected:null };
  if (key === 'delete') moves.splice(target, 1);
  else if (key === "'" || key === '2') {
    if (!moves[target]) return { text, selected:null };
    const base = moves[target].replace(/[1-4]?'?$/, '');
    moves[target] = base + (moves[target] === base + key ? '' : key);
  } else moves.splice(selected ?? moves.length, selected === null ? 0 : 1, ...tokensOf(cleanMoves(key)));
  return { text:moves.join(' '), selected:null };
}
