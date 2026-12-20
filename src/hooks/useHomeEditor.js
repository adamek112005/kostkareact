import { useHomePlacement } from './useHomePlacement.js';
import { useEffect, useRef, useState } from 'react';
import { elementProps } from '../domain/homeLayout.js';

export function useHomeEditor(model, paused) {
  const [moveMode,setMoveMode] = useState(null);
  const [session, setSession] = useState(null);
  const [selected, select] = useState('');
  const history = useRef([]);
  const last = useRef(null);
  const active = Boolean(session && !paused);
  const moving = active && !!moveMode && !model.saving;
  const placement = useHomePlacement({ moving, paused, profile:model.profile, change });
  const profile = model.profile;
  function setMoving(enabled) {
    last.current = null;
    if (enabled) {
      setMoveMode({ profile, history:history.current });
      history.current = [];
    } else {
      history.current = [...moveMode.history, ...history.current].slice(-40);
      setMoveMode(null);
    }
  }
  function cancelMove() {
    history.current = moveMode.history;
    last.current = null;
    model.update(moveMode.profile);
    setMoveMode(null);
  }
  function begin(direct = false) {
    setMoveMode(null);
    history.current = [];
    last.current = null;
    select('');
    setSession({ profile, direct });
    window.scrollTo(0, 0);
  }
  function change(update, gesture) {
    if (model.saving) return;
    if (!gesture || last.current !== gesture) {
      history.current = [...history.current.slice(-39), { profile, selected }];
    }
    last.current = gesture;
    model.update(update);
  }
  function undo() {
    const previous = history.current.pop();
    if (!previous) return;
    last.current = null;
    model.update(previous.profile);
    select(previous.selected);
  }
  function cancel() {
    if (model.saving) return;
    model.update(session.profile);
    setSession(null);
  }
  async function save() {
    if (await model.save(true)) setSession(null);
  }
  function finishGesture() { last.current = null; }
  useEffect(() => {
    if (!active) return;
    function keyboard(event) {
      if (event.key === 'Escape' && !document.querySelector('.modal-backdrop')) moveMode ? cancelMove() : select('');
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [active,moveMode]);
  function pick(event) {
    const element = event.target.closest('[data-home]');
    if (!element || element.closest('.modal-backdrop')) return;
    event.preventDefault();
    event.stopPropagation();
    finishGesture();
    if (!moving) select(element.dataset.home);
  }
  function item(id, extra) {
    const props = elementProps(profile, id, extra);
    if (!paused && profile.home.positions[id]) props['data-free'] = id;
    if (active) {
      props.tabIndex = 0;
      props['data-picked'] = selected === id || undefined;
    }
    return props;
  }
  const handlers = active ? {
    onClickCapture: pick,
    onKeyDownCapture: event => { if (['Enter', ' '].includes(event.key)) pick(event); },
  } : {};
  return { begin, direct: session?.direct, active, moving, setMoving, cancelMove, handlers: { ...placement, ...handlers }, item, selected, select, change, undo, canUndo: history.current.length > 0,
    cancel, save, finishGesture };
}
