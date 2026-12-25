// Stable token order is part of the stored format. Unknown notations fall back
// to the existing lossless format instead of being normalized or discarded.
const BASES = ['U', 'R', 'F', 'D', 'L', 'B', 'u', 'r', 'f', 'd', 'l', 'b', 'M', 'E', 'S', 'x', 'y', 'z', 'Uw', 'Rw', 'Fw', 'Dw', 'Lw', 'Bw'];
const TOKENS = BASES.flatMap(base => ['', "'", '2', '3', '4'].map(suffix => base + suffix));
const TOKEN_INDEX = new Map(TOKENS.map((token, index) => [token, index]));
const MAX_TIME = BigInt(Number.MAX_SAFE_INTEGER);

function checksum(bytes) {
  let value = 2166136261;
  for (const byte of bytes) value = Math.imul(value ^ byte, 16777619) >>> 0;
  return value;
}

function putVarint(bytes, number) {
  do {
    let byte = Number(number & 127n);
    number >>= 7n;
    if (number) byte |= 128;
    bytes.push(byte);
  } while (number);
}

export function packBinaryMoves(moves) {
  const bytes = [];
  let previous = 0n;
  for (const move of moves) {
    const token = TOKEN_INDEX.get(move.m);
    if (token === undefined || !Number.isSafeInteger(move.t) || move.t < 0 || Object.is(move.t, -0)) return null;
    const next = move.simultaneousWithNext === undefined ? 0 : move.simultaneousWithNext ? 2 : 1;
    const second = move.simultaneousWithSecondNext === undefined ? 0 : move.simultaneousWithSecondNext ? 2 : 1;
    const flags = Number(Boolean(move.approximate)) | (next << 1) | (second << 3);
    bytes.push(token | (flags ? 128 : 0));
    if (flags) bytes.push(flags);
    const time = BigInt(move.t), difference = time - previous;
    putVarint(bytes, difference >= 0n ? difference * 2n : -difference * 2n - 1n);
    previous = time;
  }
  const data = Uint8Array.from(bytes);
  return { data, checksum: checksum(data) };
}

export function unpackBinaryMoves(value) {
  if (!value || Object.keys(value).length !== 2 || !(value.data instanceof Uint8Array) || !Number.isInteger(value.checksum) || value.checksum < 0 || value.checksum > 0xffffffff || checksum(value.data) !== value.checksum) throw new Error('Invalid compressed move data.');
  const data = value.data, moves = [];
  let offset = 0, previous = 0n;
  while (offset < data.length) {
    const header = data[offset++], token = header & 127;
    if (token >= TOKENS.length) throw new Error('Invalid compressed move data.');
    let flags = 0;
    if (header & 128) {
      if (offset >= data.length) throw new Error('Invalid compressed move data.');
      flags = data[offset++];
      if (!flags || (flags & ~31) || ((flags >> 1) & 3) === 3 || ((flags >> 3) & 3) === 3) throw new Error('Invalid compressed move data.');
    }
    let encoded = 0n, shift = 0n, complete = false;
    for (let count = 0; count < 8 && offset < data.length; count++) {
      const byte = data[offset++];
      encoded |= BigInt(byte & 127) << shift;
      if (!(byte & 128)) { complete = true; break; }
      shift += 7n;
    }
    if (!complete) throw new Error('Invalid compressed move data.');
    const difference = (encoded & 1n) ? -(encoded + 1n) / 2n : encoded / 2n;
    const time = previous + difference;
    if (time < 0n || time > MAX_TIME) throw new Error('Invalid compressed move data.');
    previous = time;
    const next = (flags >> 1) & 3, second = (flags >> 3) & 3;
    moves.push({ m: TOKENS[token], t: Number(time), ...(flags & 1 ? { approximate: true } : {}), ...(next ? { simultaneousWithNext: next === 2 } : {}), ...(second ? { simultaneousWithSecondNext: second === 2 } : {}) });
  }
  return moves;
}
