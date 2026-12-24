import { useEffect, useRef, useState } from 'react';
import { changeMoves, cleanMoves, movePads, tokensOf } from '../domain/moveKeyboard.js';
import { readClipboardText } from '../services/nativeUtilities.js';
import './moveKeyboard.css';

function Icon({ path }) {
  return <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>;
}

export default function MoveKeyboard({ value, onChange, extended = false, children }) {
  const [pad,setPad] = useState('Faces');
  const [system,setSystem] = useState(false);
  const [selected,setSelected] = useState(null);
  const [notice,setNotice] = useState('');
  const history = useRef([]);
  const field = useRef(null);
  const hold = useRef(null);
  const repeated = useRef(false);
  const latest = useRef(null);
  const modified = useRef(null);
  const moves = tokensOf(value);
  const limit = extended ? Math.max(4096, value.length) : 1000;
  const label = extended ? 'Stage moves' : 'Scramble moves';

  useEffect(() => {
    if (system) field.current?.focus();
    else if (selected === null && modified.current === null && field.current)
      field.current.scrollTop = field.current.scrollHeight;
  }, [value,system,selected]);

  function stop() { clearTimeout(hold.current); }
  useEffect(() => () => { stop(); latest.current = null; }, []);
  function commit(text, next = null, modifierTarget = null) {
    if (text.length > limit) { setNotice('Too many characters. Shorten the sequence.'); return; }
    if (text !== value) {
      history.current.push({ text:value, selected });
      if (history.current.length > 100) history.current.shift();
    }
    modified.current = modifierTarget;
    setNotice('');
    setSelected(next);
    onChange(text);
  }
  function press(key) {
    const suffix = key === "'" || key === '2';
    const target = suffix ? selected ?? modified.current : selected;
    const result = changeMoves(value, target, key);
    commit(result.text, null, key === 'delete' || key === 'clear' ? null : target);
  }
  useEffect(() => { latest.current = moves.length ? press : null; });
  function undo() {
    const last = history.current.pop();
    if (!last) return;
    modified.current = null;
    setNotice('');
    setSelected(last.selected);
    onChange(last.text);
  }
  async function paste() {
    const snapshot = field.current;
    const version = history.current.at(-1);
    try {
      const text = (await readClipboardText()).trim();
      if (snapshot !== field.current || version !== history.current.at(-1) || !text) return;
      const next = tokensOf(value);
      next.splice(selected ?? next.length, selected === null ? 0 : 1, ...tokensOf(cleanMoves(text)));
      commit(next.join(' '));
    } catch {
      setSystem(true);
      setNotice('Paste directly in the text field using your device keyboard.');
    }
  }
  function beginDelete(event) {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    repeated.current = false;
    stop();
    hold.current = setTimeout(function repeat() {
      repeated.current = true;
      if (!latest.current) return;
      latest.current('delete');
      hold.current = setTimeout(repeat,110);
    },450);
  }
  return <>
    {system ? <textarea aria-label={label} ref={field} rows={2} maxLength={limit} value={value}
      autoCorrect="off" autoCapitalize="off" spellCheck={false} onChange={event => commit(cleanMoves(event.target.value))}/>
      : <div className="mk-input" ref={field} role="group" aria-label={label}
          onClick={() => { modified.current = null; setSelected(null); }}>
        {!moves.length && <span>R U R' U' F2 …</span>}
        {moves.map((move,i) => <button key={i} aria-label={move + ', move ' + (i+1)} aria-pressed={i === selected}
          onClick={event => { event.stopPropagation(); modified.current = null; setSelected(selected === i ? null : i); }}>{move}</button>)}
      </div>}
    <div className="mk-count">{moves.length} {moves.length === 1 ? 'move' : 'moves'}{selected !== null && ' · Replace move ' + (selected+1)}</div>
    {!system && children}
    <div className="mk-panel">
      <div className="mk-tools">
        <button aria-label={system ? 'Show cube keyboard' : 'Show system keyboard'} aria-pressed={system}
          onClick={() => { setSystem(!system); setSelected(null); modified.current = null; setNotice(''); }}>
          <Icon path="M2 5h20v14H2z M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8"/>
        </button>
        <button onClick={paste}>Paste</button>
        <button disabled={!value} onClick={() => press('clear')}>Clear</button>
        <button aria-label="Undo" disabled={!history.current.length} onClick={undo}><Icon path="M9 4 3 10l6 6M3 10h12a5 5 0 0 1 0 10h-4"/></button>
      </div>
      {notice && <small role="status">{notice}</small>}
      {!system && <>
        {extended && <div className="mk-tabs">{Object.keys(movePads).map(name =>
          <button key={name} aria-pressed={pad === name} onClick={() => setPad(name)}>{name}</button>)}</div>}
        <div className="mk-keys">
          {movePads[pad].map(key => <button key={key} data-color={key[0]} onClick={() => press(key)}>{key}</button>)}
          {["'",'2'].map(key => <button key={key} disabled={!moves.length} onClick={() => press(key)}>{key}</button>)}
          <button aria-label="Backspace" disabled={!moves.length} onPointerDown={beginDelete} onPointerCancel={stop}
            onPointerUp={stop} onLostPointerCapture={stop} onClick={event => { if (!event.detail || !repeated.current) press('delete'); }}>
            <Icon path="M9 4H22V20H9L2 12Z M12 9l6 6m0-6-6 6"/>
          </button>
        </div>
      </>}
    </div>
  </>;
}
