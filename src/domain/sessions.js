import { hexColor } from './sessionColor.js';
import { effectiveTime } from './statistics.js';

export const colors = ['#a78bfa','#38bdf8','#34d399','#fbbf24','#fb7185','#e879f9'];
export const icons = ['Folder','Cube','Bolt','Gauge','Crown','Bars'];
const main = { id:'main', name:'Main Session', color:colors[0], icon:'Folder', archived:false };
const valid = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id) && id !== 'all';
export const sessionOf = solve => valid(solve.sessionId) ? solve.sessionId : 'main';
export const puzzleOf = solve => typeof solve.puzzle === 'string' && solve.puzzle.trim() ? solve.puzzle : '3x3';
export function assign(solve,id) {
  return { ...solve, puzzle:puzzleOf(solve), sessionId:valid(id) ? id : 'main' };
}

export function catalog(saved, solves = []) {
  const index = new Map([['main',main]]);
  for (const item of Array.isArray(saved?.list) ? saved.list : []) {
    if (!valid(item?.id) || typeof item.name !== 'string' || !item.name.trim()) continue;
    index.set(item.id, {
      id:item.id, name:item.name.trim().slice(0,40),
      color:hexColor(item.color) ?? main.color,
      icon:icons.includes(item.icon) ? item.icon : main.icon,
      archived:item.id !== 'main' && item.archived === true,
    });
  }
  for (const solve of solves) {
    const id = sessionOf(solve);
    if (!index.has(id)) index.set(id,{...main,id,name:'Recovered session '+index.size});
  }
  const selected = index.get(saved?.activeId);
  return { list:[...index.values()], activeId:selected && !selected.archived ? selected.id : 'main' };
}

export function groupHistory(solves) {
  const groups = new Map();
  for (const solve of solves) {
    const id = sessionOf(solve);
    if (!groups.has(id)) groups.set(id,{ rows:[], best:Infinity });
    const group = groups.get(id);
    group.rows.push(solve);
    if (!solve.unverifiedTime && !solve.dnf && Number(solve.time)>0) group.best = Math.min(group.best,effectiveTime(solve));
  }
  return groups;
}

export function relocate(rows,from,to,ids) {
  if (!valid(to) || !valid(from) || from === to) throw new Error('Choose a different session.');
  const selection = ids && new Set(ids);
  return rows.map(row => sessionOf(row) === from && (!selection || selection.has(row.id)) ? {...row,sessionId:to} : row);
}
