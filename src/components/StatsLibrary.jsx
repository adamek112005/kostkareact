import HomeIcon from './HomeIcon.jsx';
import { Coverage, useMastery } from './Mastery.jsx';
import { OLL_CASES, PLL_CASES, F2L_CASES } from '../domain/algorithms.js';
import StatsSection from './StatsSection.jsx';
import CaseImage from './CaseImage.jsx';

const sets = [
  { name:'OLL', items:OLL_CASES, id:22 },
  { name:'PLL', items:PLL_CASES, id:'T' },
  { name:'F2L', items:F2L_CASES, id:4 },
];

export default function StatsLibrary({ snapshot, onOpenSet, solves, active }) {
  const counts = useMastery(solves, active);
  const cases = (snapshot?.cases || []).map(row => ({
    ...row, item: sets.find(s => s.name === row.set)?.items.find(item => String(item.id) === row.id)
  })).filter(row => row.item);
  const practice = cases.filter(row => row.count >= 5).sort((a,b) => b.time/b.count - a.time/a.count).slice(0,3);
  return <>
    <StatsSection name="algorithms" title="Algorithm library">
      <div className="stats-set-grid">{sets.map(({name,items,id}) =>
        <button type="button" className="stats-set" key={name} onClick={() => onOpenSet(name)}>
          <span className="stats-set-image"><CaseImage instant set={name} item={items.find(item => item.id === id)} /></span>
          <strong>{name}</strong><small>{name === 'F2L' ? 'Basic / Advanced' : items.length+' cases'}</small>
        </button>)}</div>
    </StatsSection>
    <StatsSection name="practice" title="Needs practice">
      {practice.length ? practice.map(({ set,item,time,rec,count }) =>
        <button className="practice-row" key={set+item.id} onClick={() => onOpenSet(set,item.id)}>
          <span className="stats-set-image"><CaseImage instant set={set} item={item} /></span>
          <span>{set} {item.id}<small>Recognition {(rec/count/1000).toFixed(2)}s</small></span>
          <strong>{(time/count/1000).toFixed(2)}s</strong><HomeIcon name="Chevron" reverse />
        </button>) : <p className="stats-empty">{snapshot ? 'Cases appear after five timed attempts.' : 'Analyzing cases…'}</p>}
    </StatsSection>
    <StatsSection name="coverage" title="Coverage">
      <Coverage counts={counts} />
    </StatsSection>
  </>;
}
