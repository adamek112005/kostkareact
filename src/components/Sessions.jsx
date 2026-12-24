import SessionColor from './SessionColor.jsx';
import { useState } from 'react';
import { colors, icons } from '../domain/sessions.js';
import { formatTime } from '../domain/statistics.js';
import Modal from './Modal.jsx';
import HomeIcon from './HomeIcon.jsx';
import './sessions.css';

function ActionLabel({icon,children,forward=false}) {
  return <><i><HomeIcon name={icon}/></i><span>{children}</span>{forward && <HomeIcon name="Chevron" reverse/>}</>;
}

export function SessionButton({ session, iconOnly, hideName, ...props }) {
  return <button type="button" className="session-trigger" data-icon-only={iconOnly || hideName} title={session.name} aria-label={session.name} aria-haspopup="dialog" {...props}>
    {iconOnly ? <i className="session-symbol" style={{color:session.color}} aria-hidden="true">
        <HomeIcon name={session.icon}/>
        <i className="session-dot" style={{backgroundColor:session.color}}/>
      </i>
      : <><i className="session-dot" style={{background:session.color}}/>{!hideName && <strong>{session.name}</strong>}<HomeIcon name="Chevron"/></>}
  </button>;
}

export default function Sessions({ model, initial, anchor, onClose, onMoved, onImport, onExport, message, solve }) {
  const {list,activeId,save,groups,rows,move} = model;
  const [page,setPage] = useState(initial);
  const [draft,setDraft] = useState(model.active);
  const [destination,setDestination] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [amount,setAmount] = useState(1);
  const quick = page==='switch';
  const archived = page==='archive';
  const visible = list.filter(s=>s.archived===archived);
  const count = rows(draft.id).length;
  const go = next => { setError(''); setPage(next); };
  function create() {
    setDraft({name:'',color:colors[list.length%colors.length],icon:'Folder',archived:false});
    go('edit');
  }
  async function run(action) {
    setBusy(true); setError('');
    try { await action(); } catch (e) { setError(e.message || 'Could not save changes.'); }
    finally { setBusy(false); }
  }
  function commit() {
    const name = draft.name.trim();
    if (!name || list.some(s=>s.id!==draft.id && s.name.toLowerCase()===name.toLowerCase())) throw new Error('Choose a unique session name.');
    if (draft.id) {
      save(list.map(s=>s.id===draft.id ? {...draft,name} : s));
      go('manage');
    } else {
      const id = globalThis.crypto?.randomUUID?.() || Date.now()+'-'+Math.random().toString(36).slice(2);
      save([...list,{...draft,id,name}],id);
      onClose();
    }
  }
  async function transfer() {
    if (!list.some(s=>!s.archived && s.id===destination && s.id!==draft.id)) throw new Error('Select a destination.');
    const ids = solve ? [solve.id] : page==='move' ? rows(draft.id).slice(0,Number(amount)).map(s=>s.id) : null;
    await move(draft.id,destination,ids);
    if (page==='merge') save(list.filter(s=>s.id!==draft.id),activeId===draft.id ? destination : activeId);
    if (solve) onMoved(); else go('manage');
  }
  const title = {switch:'Switch session',manage:'Manage sessions',archive:'Archived sessions',options:draft.name,
    edit:draft.id?'Edit session':'New session',merge:'Merge sessions',move:solve?'Move solve':'Move solves',remove:'Delete session?'}[page];
  return <Modal style={quick?{"--anchor-top":anchor.top+"px","--anchor-x":anchor.left+"px"}:undefined} title={title} className={'session-panel'+(quick?' session-quick':'')} showHeader={!quick} onClose={busy?ignore:onClose}>
    <fieldset disabled={busy} className="session-body">
      {['manage','switch','archive'].includes(page) && <>
        {visible.map(s=>{
          const total=rows(s.id).length;
          const best=groups.get(s.id)?.best;
          const active=activeId===s.id;
          const options=()=>{setDraft(s);setDestination('');setAmount(1);go('options');};
          return <div key={s.id} className="session-row" data-current={active}>
            <button aria-pressed={active} onClick={archived?options:()=>run(()=>{save(list,s.id);onClose();})}>
              {quick?<i className="session-dot" style={{background:s.color}}/>:<i style={{color:s.color}}><HomeIcon name={s.icon}/></i>}
              <strong>{s.name}</strong>
              <small>{total.toLocaleString('en-US')} {total===1?'solve':'solves'}{!quick && Number.isFinite(best) && ' · Best '+formatTime(best)+'s'}</small>
              {active && <HomeIcon name="Check"/>}
            </button>
            {!quick && <button aria-label={'Options for '+s.name} onClick={options}><HomeIcon name="More"/></button>}
          </div>;
        })}
        {archived && !visible.length && <p>No archived sessions.</p>}
        {page==='manage' && <button onClick={()=>go('archive')}><HomeIcon name="Folder"/>Archived sessions <small>{list.length-visible.length}</small></button>}
        {!archived && <button className="session-primary" onClick={create}><HomeIcon name="Plus"/>New session</button>}
        {quick && <button onClick={()=>go('manage')}><HomeIcon name="Folder"/>Manage sessions</button>}
      </>}
      {page==='options' && <>
        <div className="session-actions">
        <button onClick={()=>go('edit')}><ActionLabel icon="Pencil" forward>Edit name, color & icon</ActionLabel></button>
        <button disabled={!count || !list.some(s=>s.id!==draft.id && !s.archived)} onClick={()=>go('move')}><ActionLabel icon="Transfer" forward>Move solves</ActionLabel></button>
        </div>
        <div className="session-actions">
        <button disabled={!count} onClick={()=>onExport(draft.id)}><ActionLabel icon="Download">Export solves</ActionLabel></button>
        <label className="session-file"><ActionLabel icon="Upload">Import solves</ActionLabel><input type="file" accept=".json,.csv,.txt" onChange={e=>onImport(e,draft.id)}/></label>
        </div>
        {draft.id!=='main' && <div className="session-actions">
          <button onClick={()=>run(()=>{save(list.map(s=>s.id===draft.id?{...s,archived:!s.archived}:s));go('manage');})}><ActionLabel icon={draft.archived?'Restart':'Archive'}>{draft.archived?'Restore':'Archive'} session</ActionLabel></button>
          <button className={count?undefined:"session-danger"} onClick={()=>go(count?'merge':'remove')}><ActionLabel icon={count?'Merge':'Trash'} forward>{count?'Merge into another session':'Delete empty session'}</ActionLabel></button>
        </div>}
        {message && <small role="status">{message}</small>}
      </>}
      {page==='edit' && <>
        <label>Session name<input maxLength={40} placeholder="e.g. Slow solves" value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
        <SessionColor value={draft.color} onChange={color=>setDraft({...draft,color})}/>
        <strong>Icon</strong><div className="session-choices">{icons.map(icon=><button key={icon} aria-label={icon} aria-pressed={draft.icon===icon} onClick={()=>setDraft({...draft,icon})}><HomeIcon name={icon}/></button>)}</div>
        <button className="session-primary" disabled={!draft.name.trim() || !draft.color} onClick={()=>run(commit)}>{draft.id?'Save changes':'Create and switch'}</button>
      </>}
      {page==='remove' && <><p>Remove the empty session “{draft.name}”?</p><button disabled={!!count} onClick={()=>run(()=>{save(list.filter(s=>s.id!==draft.id));go('manage');})}>Delete session</button></>}
      {['move','merge'].includes(page) && <>
        {page==='merge' && <p>Move all {count} solves from “{draft.name}” and remove the source session. This cannot be undone.</p>}
        {page==='move' && !solve && <label>Most recent solves from {draft.name} (1–{count})<input type="number" min="1" max={count} value={amount} onChange={e=>setAmount(e.target.value)}/></label>}
        <label>Move to<select value={destination} onChange={e=>setDestination(e.target.value)}><option value="">Select a session</option>{list.filter(s=>s.id!==draft.id&&!s.archived).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <button className="session-primary" disabled={!destination || (page==='move' && (!Number.isInteger(+amount)||amount<1||amount>count))} onClick={()=>run(transfer)}>{page==='merge'?'Confirm merge':'Move'}</button>
      </>}
      {!quick && page!=='manage' && <button className="session-back" onClick={solve?onClose:()=>go('manage')}><HomeIcon name="Arrow"/>{solve?'Cancel':'Back to sessions'}</button>}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  </Modal>;
}
function ignore() {}
