import { useEffect, useId, useMemo, useRef } from 'react';
import { formatSolveTime } from '../domain/statistics.js';
import { sortSolveEntries } from '../domain/solveList.js';

const PAGE_SIZE = 500;

import HomeIcon from './HomeIcon.jsx';
export default function SolveList({ solves, onSelect, sortBy, setSortBy, direction, setDirection, page, setPage, includeDnf, setIncludeDnf }) {
  const listRef = useRef(null);
  const scrollbarRef = useRef(null);
  const thumbRef = useRef(null);
  const dragOffsetRef = useRef(null);
  const scrollbarTimerRef = useRef(null);
  const listId = useId();
  const ordered = useMemo(() => sortSolveEntries(solves, sortBy, direction).filter(entry => includeDnf || !entry.solve.dnf), [solves, sortBy, direction, includeDnf]);
  const pages = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  const rows = ordered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [currentPage, sortBy, direction, includeDnf]);

  useEffect(() => () => clearTimeout(scrollbarTimerRef.current), []);

  function updateScrollbar() {
    const list = listRef.current;
    const track = scrollbarRef.current;
    const thumb = thumbRef.current;
    if (!list || !track || !thumb) return;
    const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
    track.hidden = maxScroll === 0;
    if (!maxScroll) return;
    const trackHeight = track.clientHeight;
    const visibleHeight = Math.min(trackHeight, Math.max(10, trackHeight * list.clientHeight / list.scrollHeight));
    const thumbHeight = Math.min(trackHeight, Math.max(44, visibleHeight));
    const progress = list.scrollTop / maxScroll;
    thumb.style.height = `${thumbHeight}px`;
    thumb.style.top = `${progress * (trackHeight - thumbHeight)}px`;
    thumb.style.setProperty('--solve-thumb-visible-height', `${visibleHeight}px`);
    thumb.style.setProperty('--solve-thumb-visible-offset', `${progress * (thumbHeight - visibleHeight)}px`);
    track.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
  }

  useEffect(() => {
    const list = listRef.current;
    const track = scrollbarRef.current;
    if (!list || !track) return;
    updateScrollbar();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateScrollbar);
    observer.observe(list);
    observer.observe(track);
    if (list.firstElementChild) observer.observe(list.firstElementChild);
    return () => observer.disconnect();
  }, [currentPage, sortBy, direction, includeDnf, rows.length]);

  function moveScrollbar(clientY) {
    const list = listRef.current;
    const track = scrollbarRef.current;
    const thumb = thumbRef.current;
    if (!list || !track || !thumb) return;
    const available = track.clientHeight - thumb.offsetHeight;
    if (available <= 0) return;
    const position = clientY - track.getBoundingClientRect().top - dragOffsetRef.current;
    list.scrollTop = Math.max(0, Math.min(1, position / available)) * (list.scrollHeight - list.clientHeight);
    updateScrollbar();
  }

  function handleScrollbarKey(event) {
    const list = listRef.current;
    if (!list) return;
    const amounts = { ArrowDown: 48, ArrowUp: -48, PageDown: list.clientHeight, PageUp: -list.clientHeight };
    if (event.key in amounts) list.scrollTop += amounts[event.key];
    else if (event.key === 'Home') list.scrollTop = 0;
    else if (event.key === 'End') list.scrollTop = list.scrollHeight;
    else return;
    event.preventDefault();
    updateScrollbar();
  }

  function releaseScrollbar(event) {
    if (dragOffsetRef.current === null) return;
    dragOffsetRef.current = null;
    const track = event.currentTarget;
    clearTimeout(scrollbarTimerRef.current);
    scrollbarTimerRef.current = setTimeout(() => track.classList.remove('is-active'), 1000);
  }

  return <div className="solve-list-content">
    <div className="solve-list-controls">
      <label className="solve-sort-field">Sort by
        <select value={sortBy} onChange={event => { const key = event.target.value; setSortBy(key); setDirection(key === 'index' ? 'desc' : 'asc'); setPage(0); }}>
          <option value="index">Index</option><option value="time">Time</option><option value="moves">Moves</option><option value="tps">TPS</option>
        </select>
      </label>
      <button type="button" className="solve-sort-direction" onClick={() => { setDirection(direction === 'asc' ? 'desc' : 'asc'); setPage(0); }} aria-label={`Sort ${direction === 'asc' ? 'descending' : 'ascending'}`}>
        {direction.toUpperCase()}<HomeIcon name="Up" reverse={direction === 'desc'} />
      </button>
      <label className="solve-dnf-filter"><span aria-label="Include DNF"><span className="include-word">Include </span>DNF</span><span className="solve-dnf-switch"><input role="switch" aria-label="Include DNF" type="checkbox" checked={includeDnf} onChange={event => { setIncludeDnf(event.target.checked); setPage(0); }} /></span></label>
    </div>
    {ordered.length ? <>
      <div className="solve-list-scroll-wrap">
      <div className="solve-list-scroll" id={listId} ref={listRef} role="region" aria-label="Solve results" tabIndex={0} onScroll={updateScrollbar}>
        <ul className="solves">{rows.map(({ solve, index, number }) => <li key={`${solve.id ?? 'solve'}-${index}`}>
          <button type="button" className={`solve-button${solve.dnf ? ' is-dnf' : solve.plus2 ? ' is-plus' : ''}`} onClick={() => onSelect(solve.id)}>
            <span>#{number}</span><strong>{formatSolveTime(solve)}</strong><span>{solve.manual || solve.count == null ? '—' : solve.count} moves</span><span>{solve.manual || solve.tps == null ? '—' : solve.tps} TPS</span><span className="solve-row-chevron" aria-hidden="true"><HomeIcon name="Chevron" reverse /></span>
          </button>
        </li>)}</ul>
      </div>
      <div className="solve-scrollbar" ref={scrollbarRef} role="scrollbar" aria-label="Scroll solve results" aria-controls={listId} aria-orientation="vertical" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0} tabIndex={0}
        onPointerDown={event => {
          if (event.button !== 0 || !thumbRef.current) return;
          event.preventDefault();
          const thumbBounds = thumbRef.current.getBoundingClientRect();
          dragOffsetRef.current = event.clientY >= thumbBounds.top && event.clientY <= thumbBounds.bottom ? event.clientY - thumbBounds.top : thumbBounds.height / 2;
          clearTimeout(scrollbarTimerRef.current);
          event.currentTarget.classList.add('is-active');
          event.currentTarget.setPointerCapture(event.pointerId);
          moveScrollbar(event.clientY);
        }}
        onPointerMove={event => { if (dragOffsetRef.current !== null && event.currentTarget.hasPointerCapture(event.pointerId)) moveScrollbar(event.clientY); }}
        onPointerUp={releaseScrollbar}
        onPointerCancel={releaseScrollbar}
        onLostPointerCapture={releaseScrollbar}
        onKeyDown={handleScrollbarKey}>
        <span className="solve-scrollbar-thumb" ref={thumbRef} />
      </div>
      </div>
      <div className="solve-pagination"><button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} aria-label="Previous page"><HomeIcon name="Chevron" />Previous</button><span>Page {currentPage + 1} of {pages}</span><button type="button" disabled={currentPage >= pages - 1} onClick={() => setPage(currentPage + 1)} aria-label="Next page">Next<HomeIcon name="Chevron" reverse /></button></div>
    </> : <p>{solves.length ? 'No solves match this filter.' : 'No solves yet.'}</p>}
  </div>;
}
