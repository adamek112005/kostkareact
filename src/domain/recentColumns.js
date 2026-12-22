export const MAX_RECENT = 50;
export const COLUMNS = { showId: 'ID', showDate: 'Date', showTime: 'Time', showMoves: 'Moves', showTps: 'TPS' };
const keys = Object.keys(COLUMNS);
export function recentSettings(input = {}) {
  const order = Array.isArray(input.columns) ? input.columns.filter(key => keys.includes(key)) : [];
  return {
    recentCount: Number.isFinite(input.recentCount) ? Math.min(MAX_RECENT,Math.max(1,Math.round(input.recentCount))) : 5,
    columns: [...new Set([...order, ...keys])],
    ...Object.fromEntries(keys.map(key => [key, typeof input[key] === 'boolean' ? input[key] : key !== 'showDate'])),
  };
}

export function recentDate({ solvedAt, source }) {
  let value = solvedAt;
  if (!value && source?.app === 'csTimer') value = Number(source.record?.[3]) * 1000;
  if (!value && source?.app === 'Twisty Timer') value = Number(source.timestamp);
  if (!value && source?.app === 'csTimer CSV') value = source.timestamp;
  if (!value || !['number','string'].includes(typeof value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function visibleRecentCount(tiles, length, hidden) {
  if (hidden || !tiles.columns.some(key => tiles[key])) return 0;
  return Math.min(length, tiles.recentCount);
}
