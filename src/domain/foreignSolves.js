import { parseRows } from './csv.js';

const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const parsedObject = value => {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { throw new Error('Invalid csTimer session metadata.'); }
};
const makeSolve = (ms, penalty, scramble, source) => {
  if (!Number.isFinite(ms) || ms < 0 || ![0, 2000, -1].includes(penalty) || typeof scramble !== 'string') throw new Error('Invalid solve in imported file. Nothing was imported.');
  return { id: uid(), time: Number((ms / 1000).toFixed(2)), ms, scramble, moves: [], manual: true, dnf: penalty === -1, ...(penalty === 2000 ? { plus2: true } : {}), source };
};

export function parseCsTimer(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const sessions = Object.keys(data).filter(key => /^session\d+$/.test(key));
  if (!sessions.length) return null;
  const props = parsedObject(data.properties || {});
  const info = parsedObject(props?.sessionData || {});
  const solves = [];
  let skipped = 0, invalid = 0;
  for (const key of sessions) {
    const records = parsedObject(data[key]);
    if (records == null) continue;
    if (!Array.isArray(records)) throw new Error('Invalid csTimer session. Nothing was imported.');
    const meta = info?.[key.slice(7)] || {};
    const puzzle = meta?.opt?.scrType || meta.scr || '333';
    if (typeof puzzle !== 'string') throw new Error('Invalid csTimer puzzle type. Nothing was imported.');
    if (!/^333(?!fm|mbf)/i.test(puzzle)) { skipped += records.length; continue; }
    for (const entry of records) {
      if (!Array.isArray(entry) || !Array.isArray(entry[0]) || entry[0].length < 2) throw new Error('Invalid csTimer solve. Nothing was imported.');
      if (entry[0].slice(0, 2).some(v => !(typeof v === 'number' || typeof v === 'string' && v.trim()) || !Number.isFinite(Number(v)))) {
        invalid++; continue;
      }
      const penalty = Number(entry[0][0]), ms = Number(entry[0][1]);
      if (ms === 0 && penalty !== -1) { invalid++; continue; }
      const source = { app: 'csTimer', session: meta.name || key, puzzle, record: entry };
      solves.push(makeSolve(ms, penalty, entry[1] ?? '', source));
    }
  }
  solves.sort((a, b) => (Number(b.source.record[3]) || 0) - (Number(a.source.record[3]) || 0));
  if (!solves.length) throw new Error(invalid ? 'Missing or invalid times: ' + invalid : 'No supported 3x3 solves were found in this csTimer file.');
  return { solves, source: 'csTimer', skipped, invalid };
}

export function parseTwistyTimer(text) {
  if (!/^\uFEFF?Puzzle,Category,Time\(millis\),Date\(millis\),Scramble,Penalty,Comment/i.test(text)) return null;
  const firstLineEnd = text.search(/\r?\n/);
  if (firstLineEnd < 0) throw new Error('No solves were found in this Twisty Timer file.');
  const rows = parseRows(text.slice(firstLineEnd + 1), ';');
  const solves = [];
  let skipped = 0;
  for (const row of rows) {
    if (row.length !== 7) throw new Error('Invalid Twisty Timer row. Nothing was imported.');
    if (row[0] !== '333') { skipped++; continue; }
    const penalty = { '0': 0, '1': 2000, '2': -1 }[row[5]];
    const ms = row[2].trim() ? Number(row[2]) : NaN;
    const source = { app: 'Twisty Timer', category: row[1], puzzle: row[0], timestamp: row[3], comment: row[6] };
    solves.push(makeSolve(ms, penalty, row[4], source));
  }
  solves.sort((a, b) => (Number(b.source.timestamp) || 0) - (Number(a.source.timestamp) || 0));
  if (!solves.length) throw new Error('No supported 3x3 solves were found in this Twisty Timer file.');
  return { solves, source: 'Twisty Timer', skipped };
}

export function parseCsTimerCsv(text) {
  if (!/^\uFEFF?No\.;Time;Comment;Scramble;Date(?:;|\r?\n)/i.test(text)) return null;
  const [, ...rows] = parseRows(text, ';');
  const solves = rows.map(row => {
    if (row.length < 5) throw new Error('Invalid csTimer CSV row. Nothing was imported.');
    const raw = row[1].trim();
    const dnf = /^DNF(?:\(|$)/i.test(raw);
    const plus2 = /\+\)?$/.test(raw);
    const value = raw.replace(/^DNF\(?/i, '').replace(/[()+]/g, '');
    const parts = value ? value.split(':') : [];
    if (parts.length > 3 || parts.some(part => !/^\d+(?:\.\d+)?$/.test(part)) || (!parts.length && !dnf)) throw new Error('Invalid time in csTimer CSV. Nothing was imported.');
    const seconds = parts.reduce((total, part) => total * 60 + Number(part), 0);
    const ms = Math.round(seconds * 1000) - (plus2 && !dnf ? 2000 : 0);
    const source = { app: 'csTimer CSV', comment: row[2], timestamp: row[4], record: row, ...(parts.length ? {} : { timeUnavailable: true }) };
    return makeSolve(ms, dnf ? -1 : plus2 ? 2000 : 0, row[3], source);
  });
  if (!solves.length) throw new Error('No solves were found in this csTimer CSV file.');
  return { solves, source: 'csTimer CSV', skipped: 0 };
}
