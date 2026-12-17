import { effectiveTime } from './statistics.js';
import { parseBackup } from './backup.js';

export function parseRows(text, delimiter = ',') {
  const rows = [];
  let row = [], field = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delimiter) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (quoted) throw new Error('Unclosed quote in CSV file.');
  row.push(field);
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

export function importSolves(text, existingIds = []) {
  const [header, ...rows] = parseRows(text);
  if (!header) throw new Error('The CSV file is empty.');
  const columns = Object.fromEntries(header.map((value, index) => [value.trim(), index]));
  const timeIndex = columns.Time ?? columns['Time (s)'];
  if (timeIndex === undefined) throw new Error('The CSV file needs a Time or Time (s) column.');
  const ids = new Set(existingIds.map(String));
  let id = Date.now();
  const solves = [];
  for (const row of rows) {
    const value = name => row[columns[name]] ?? '';
    const embedded = value('Cubert data').trim();
    if (embedded) {
      let original;
      try {
        const parsed = JSON.parse(embedded);
        [original] = parseBackup(JSON.stringify({ format: 'smart-cube-timer-backup', version: 1, solves: [parsed] }));
      } catch { throw new Error('Invalid Cubert data in CSV. Nothing was imported.'); }
      let restoredId = original.id;
      if ((typeof restoredId !== 'number' && typeof restoredId !== 'string') || String(restoredId).trim() === '' || ids.has(String(restoredId))) {
        while (ids.has(String(id))) id++;
        restoredId = id++;
      }
      ids.add(String(restoredId));
      solves.push({ ...original, id: restoredId });
      continue;
    }
    const timeText = (row[timeIndex] ?? '').trim();
    const dnf = timeText.toUpperCase() === 'DNF' || value('Status').trim().toUpperCase() === 'DNF';
    const effectiveSeconds = Number(timeText);
    if (!dnf && (!timeText || !Number.isFinite(effectiveSeconds) || effectiveSeconds < 0)) continue;
    const plus2 = !dnf && value('Penalty').trim() === '+2';
    const time = dnf ? 0 : Math.max(0, effectiveSeconds - (plus2 ? 2 : 0));
    const moves = columns.Solution !== undefined ? value('Solution') : value('Move log');
    const count = Number(value('Moves')) || (moves.trim() ? moves.trim().split(/\s+/).length : 0);
    while (ids.has(String(id))) id++;
    ids.add(String(id));
    solves.push({ id: id++, time, ms: Math.round(time * 1000), count,
      tps: Number(value('TPS')) || (time ? count / time : 0), scramble: value('Scramble'), moves, dnf, plus2,
      ...(value('Mode').trim().toLowerCase() === 'manual' ? { manual: true } : {}) });
  }
  if (!solves.length) throw new Error('No valid solves were found in this CSV file.');
  return solves;
}

export function exportSolves(solves) {
  const quote = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const rows = [['Number', 'Time', 'Penalty', 'Moves', 'TPS', 'Scramble', 'Solution', 'Mode', 'Cubert data']];
  solves.forEach((s, i) => {
    const moves = Array.isArray(s.moves) ? s.moves.map(m => typeof m === 'string' ? m : m.m).join(' ') : String(s.moves || '').split(/\s+/).map(m => m.split('@')[0]).join(' ');
    rows.push([solves.length - i, s.dnf ? 'DNF' : effectiveTime(s).toFixed(2), s.dnf ? 'DNF' : s.plus2 ? '+2' : '', s.count, s.tps, s.scramble, moves, s.manual ? 'Manual' : '', JSON.stringify(s)]);
  });
  return rows.map(row => row.map(quote).join(',')).join('\r\n');
}
