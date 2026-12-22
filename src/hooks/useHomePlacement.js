import { useLayoutEffect, useRef } from 'react';
import { snapDrag } from '../domain/homeSnap.js';
import { fitScale, positionBounds, resizeFromCorner, setPosition } from '../domain/homePosition.js';

function viewport(root, movingKey) {
  const style = getComputedStyle(root);
  const inset = side => Math.max(8, parseFloat(style.getPropertyValue('--safe-' + side)) || 0);
  return { width: document.documentElement.clientWidth, height: window.innerHeight,
    noticeHeight: movingKey === 'notice' ? 0 : root.querySelector('.home-notices')?.getBoundingClientRect().height ?? 0,
    left: inset('left'), right: inset('right'), top: inset('top'), bottom: inset('bottom'),
    scroll: window.scrollY, pageHeight: root.offsetHeight + root.offsetTop };
}

function origin(node) {
  const rect = node.getBoundingClientRect();
  const zoom = parseFloat(getComputedStyle(node).zoom) || 1;
  return { rect, zoom, left: rect.left - (parseFloat(node.style.getPropertyValue('--move-x')) || 0) * zoom,
    top: rect.top - (parseFloat(node.style.getPropertyValue('--move-y')) || 0) * zoom };
}

function translate(node, base, target) {
  node.style.setProperty('--move-x', (target.x - base.left) / base.zoom + 'px');
  node.style.setProperty('--move-y', (target.y - base.top) / base.zoom + 'px');
}

function stretch(node, scale) {
  for (const axis of ['x','y']) {
    const value = axis === 'x' ? scale?.scaleX : scale?.scaleY;
    if (value == null || value === 1) node.style.removeProperty('--stretch-' + axis);
    else node.style.setProperty('--stretch-' + axis, value);
  }
}

function naturalSize(node, rect) {
  return {
    width:rect.width / (Number(node.style.getPropertyValue('--stretch-x')) || 1),
    height:rect.height / (Number(node.style.getPropertyValue('--stretch-y')) || 1),
  };
}

function clear(node) {
  stretch(node, null);
  node.style.removeProperty('--move-x');
  node.style.removeProperty('--move-y');
}

function guideTargets(main, dragged) {
  const targets = [];
  for (const node of main.querySelectorAll('[data-home]')) {
    if (node === dragged || node.parentElement.closest('[data-home], .modal-backdrop, .stats-overlay')) continue;
    targets.push(node.getBoundingClientRect());
  }
  return targets;
}

function showGuides(layer, guides) {
  if (!layer) return;
  layer.hidden = !guides;
  for (const axis of ['x','y']) {
    const value = guides?.[axis];
    if (value == null) layer.style.removeProperty('--line-' + axis);
    else layer.style.setProperty('--line-' + axis, value + 'px');
  }
}

function alignHandles(main, node) {
  const handles = main?.querySelector('.move-handles');
  if (!handles) return;
  const rect = node?.isConnected && node.getBoundingClientRect();
  const view = viewport(main);
  handles.hidden = !rect || !rect.width || !rect.height || rect.bottom <= view.top ||
    rect.top >= view.height - view.bottom || rect.right <= view.left || rect.left >= view.width - view.right;
  if (handles.hidden) return;
  const x = value => Math.max(view.left+16, Math.min(view.width-view.right-16,value));
  const y = value => Math.max(view.top+16, Math.min(view.height-view.bottom-16,value));
  const place = (side, value) => handles.style.setProperty('--handle-' + side, value + 'px');
  place('left', x(rect.left-5));
  place('top', y(rect.top-5));
  place('right', x(rect.right+5));
  place('bottom', y(rect.bottom+5));
}

export function useHomePlacement({ moving, paused, profile, change }) {
  const root = useRef(null);
  const drag = useRef(null);
  const positions = profile.home.positions;
  const selected = useRef(null);
  function choose(node) {
    if (selected.current) delete selected.current.dataset.moveSelected;
    selected.current = node;
    if (node) node.dataset.moveSelected = 'true';
    alignHandles(root.current, node);
  }
  // Measure only customized screens. Observe late layout changes (fonts, cube,
  // result rows) without adding React updates to the BLE event path.
  useLayoutEffect(() => {
    const main = root.current;
    if (!main || paused || !Object.keys(positions).length) return;
    let nodes = [];
    function layout() {
      if (!nodes.length) return;
      const view = viewport(main);
      const stationary = nodes.filter(node => node !== drag.current?.node && positions[node.dataset.free]);
      for (const node of stationary) {
        const key = node.dataset.free;
        const point = positions[key];
        if (point.scaleX) stretch(node, fitScale(key, naturalSize(node,node.getBoundingClientRect()), view, point));
      }
      const placements = stationary.map(node => {
        const base = origin(node);
        const key = node.dataset.free;
        // Multiple messages share one saved position. Keep their natural stack.
        if (key === 'notice' && node.parentElement.childElementCount > 1) {
          return { node, base, target: { x:base.left, y:base.top } };
        }
        const bounds = positionBounds(base.rect, key === 'notice' ? { ...view, noticeHeight:0 } : view, key === 'statistics');
        return { node, base, target: bounds.project(positions[key]) };
      });
      for (const {node,base,target} of placements) translate(node, base, target);
      if (moving) alignHandles(main, selected.current);
    }
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(layout) : null;
    function observe() {
      nodes = [...main.querySelectorAll('[data-free]')];
      observer?.disconnect();
      observer?.observe(main);
      const notices = main.querySelector('.home-notices');
      if (notices) observer?.observe(notices);
      for (const node of main.querySelectorAll('[data-home]')) observer?.observe(node);
      layout();
    }
    observe();
    // Only rebind on a change to the set of home elements. Ignore text and
    // animated cubies while scrambling or replaying.
    const mounted = new MutationObserver(records => {
      const editable = node => node.nodeType === 1 && (node.matches('[data-home]') || node.querySelector('[data-home]'));
      if (records.some(r => [...r.addedNodes, ...r.removedNodes].some(editable))) observe();
    });
    mounted.observe(main, { childList:true, subtree:true });
    window.addEventListener('resize', layout);
    return () => {
      mounted.disconnect();
      observer?.disconnect();
      window.removeEventListener('resize', layout);
      for (const node of nodes) if (drag.current?.node !== node) clear(node);
    };
  },[positions, moving, paused]);

  function stop(commit) {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    cancelAnimationFrame(d.frame);
    showGuides(d.layer, null);
    delete d.node.dataset.dragging;
    delete d.main.dataset.dragging;
    if (d.capture.hasPointerCapture(d.pointer)) d.capture.releasePointerCapture(d.pointer);
    clear(d.node);
    if (commit && d.point) change(p => setPosition(p, d.key, d.point));
    else if (d.original && d.node.dataset.free) {
      const view = viewport(d.main, d.key);
      if (d.original.scaleX) stretch(d.node, fitScale(d.key,d.baseSize,view,d.original));
      const base = origin(d.node);
      translate(d.node, base, positionBounds(base.rect, view, d.pinned).project(d.original));
    }
    if (!commit || !d.point) alignHandles(d.main, selected.current);
  }

  useLayoutEffect(() => {
    if (!moving) return;
    const main = root.current;
    if (!main) return;
    // Carry the current selection into Move without detaching individual result rows.
    const picked = main.querySelector('[data-picked]');
    if (picked) choose(picked.closest('[data-home="recentGroup"]') || picked);
    const cancel = () => stop(false);
    const refresh = () => alignHandles(main, selected.current);
    const observer = new ResizeObserver(refresh);
    observer.observe(main);
    window.addEventListener('scroll',refresh);
    window.addEventListener('resize',refresh);
    window.addEventListener('blur',cancel);
    window.addEventListener('resize',cancel);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll',refresh);
      window.removeEventListener('resize',refresh);
      window.removeEventListener('blur',cancel);
      window.removeEventListener('resize',cancel);
      cancel();
      choose(null);
    };
  },[moving]);

  useLayoutEffect(() => {
    if (moving) alignHandles(root.current, selected.current);
  },[moving,positions]);

  function draw(d, autoScroll = true) {
    if (drag.current !== d) return;
    if (!d.node.isConnected) return stop(false);
    const view = viewport(d.main, d.key);
    if (d.resize) {
      const scale = resizeFromCorner(d.key,d.baseSize,d.rect,view,d.x-d.startX,d.y-d.startY);
      stretch(d.node, scale);
      const base = origin(d.node);
      const bounds = positionBounds(base.rect,view,d.pinned);
      d.point = { ...bounds.capture(d.rect.left,d.rect.top), ...scale };
      translate(d.node,base,bounds.project(d.point));
      alignHandles(d.main,d.node);
      return;
    }
    const edge = d.y < 36 ? -8 : d.y > view.height - 36 ? 8 : 0;
    const scrollBefore = view.scroll;
    if (autoScroll && !d.pinned && edge) {
      window.scrollBy(0, edge);
      view.scroll = window.scrollY;
    }
    const base = origin(d.node);
    const result = snapDrag(base.rect, view, guideTargets(d.main, d.node), {
      x:d.x - d.offsetX, y:d.y - d.offsetY, pinned:d.pinned, touch:d.touch, previous:d.guides,
    });
    d.point = result.point;
    d.guides = result.guides;
    translate(d.node, base, result.target);
    showGuides(d.layer, result.guides);
    alignHandles(d.main,d.node);
    if (view.scroll !== scrollBefore) d.frame = requestAnimationFrame(() => draw(d));
  }

  function start(event) {
    if (!event.isPrimary || event.button !== 0 || drag.current || event.target.closest('.move-toolbar,.modal-backdrop')) return;
    const handle = event.target.closest('[data-handle]');
    const node = handle ? selected.current : event.target.closest('[data-home="recentGroup"]') || event.target.closest('[data-home]');
    if (!node?.isConnected) return choose(null);
    if (!handle) choose(node);
    event.preventDefault();
    event.stopPropagation();
    const key = node.dataset.home;
    const rect = node.getBoundingClientRect();
    const main = root.current;
    const capture = handle || node;
    capture.setPointerCapture(event.pointerId);
    node.dataset.dragging = main.dataset.dragging = 'true';
    drag.current = { node, main, key, capture, rect, baseSize:naturalSize(node, rect),
      resize:handle?.dataset.handle === 'resize', startX:event.clientX, startY:event.clientY,
      pointer:event.pointerId, pinned:key === 'statistics', original:positions[key],
      layer:main.querySelector('.move-guides'), touch:event.pointerType === 'touch',
      offsetX:event.clientX - rect.left, offsetY:event.clientY - rect.top, x:event.clientX, y:event.clientY };
  }
  function move(event) {
    const d = drag.current;
    if (!d || d.pointer !== event.pointerId) return;
    if (!d.moved && Math.hypot(event.clientX - d.x,event.clientY - d.y) < 4) return;
    d.moved = true;
    d.x = event.clientX;
    d.y = event.clientY;
    cancelAnimationFrame(d.frame);
    d.frame = requestAnimationFrame(() => draw(d));
  }
  function end(event) {
    const d = drag.current;
    if (!d || d.pointer !== event.pointerId) return;
    const commit = event.type === 'pointerup';
    // Flush the final position, even on a fast release between frames.
    if (commit && d.moved) {
      d.x = event.clientX;
      d.y = event.clientY;
      draw(d, false);
    }
    stop(commit);
  }
  return { ref:root, ...(moving && { 'data-moving':true, onPointerDownCapture:start, onPointerMoveCapture:move,
    onPointerUpCapture:end, onPointerCancelCapture:end, onLostPointerCapture:end }) };
}
