import { useLayoutEffect, useRef } from 'react';
import { positionBounds, setPosition } from '../domain/homePosition.js';

function viewport(root) {
  const style = getComputedStyle(root);
  const inset = side => Math.max(8, parseFloat(style.getPropertyValue('--safe-' + side)) || 0);
  return { width: document.documentElement.clientWidth, height: window.innerHeight,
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

function clear(node) {
  node.style.removeProperty('--move-x');
  node.style.removeProperty('--move-y');
}

export function useHomePlacement({ moving, paused, profile, change }) {
  const root = useRef(null);
  const drag = useRef(null);
  const positions = profile.home.positions;
  // Measure only customized screens. Observe late layout changes (fonts, cube,
  // result rows) without adding React updates to the BLE event path.
  useLayoutEffect(() => {
    const main = root.current;
    if (!main || paused || !Object.keys(positions).length) return;
    let nodes = [];
    function layout() {
      if (!nodes.length) return;
      const view = viewport(main);
      const placements = nodes.filter(node => node !== drag.current?.node).map(node => {
        const base = origin(node);
        const key = node.dataset.free;
        return { node, base, target: positionBounds(base.rect,view,key === 'statistics').project(positions[key]) };
      });
      for (const {node,base,target} of placements) translate(node, base, target);
    }
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(layout) : null;
    function observe() {
      nodes = [...main.querySelectorAll('[data-free]')];
      observer?.disconnect();
      observer?.observe(main);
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
    delete d.node.dataset.dragging;
    delete d.main.dataset.dragging;
    if (d.node.hasPointerCapture(d.pointer)) d.node.releasePointerCapture(d.pointer);
    clear(d.node);
    if (commit && d.point) change(p => setPosition(p, d.key, d.point));
    else if (d.original && d.node.dataset.free) {
      const base = origin(d.node);
      translate(d.node, base, positionBounds(base.rect, viewport(d.main), d.pinned).project(d.original));
    }
  }

  useLayoutEffect(() => {
    if (!moving) return;
    const cancel = () => stop(false);
    window.addEventListener('blur',cancel);
    window.addEventListener('resize',cancel);
    return () => {
      window.removeEventListener('blur',cancel);
      window.removeEventListener('resize',cancel);
      cancel();
    };
  },[moving]);

  function draw(d) {
    if (drag.current !== d) return;
    if (!d.node.isConnected) return stop(false);
    const view = viewport(d.main);
    const edge = d.y < 36 ? -8 : d.y > view.height - 36 ? 8 : 0;
    const scrollBefore = view.scroll;
    if (!d.pinned && edge) {
      window.scrollBy(0, edge);
      view.scroll = window.scrollY;
    }
    const base = origin(d.node);
    const bounds = positionBounds(base.rect, view, d.pinned);
    d.point = bounds.capture(d.x - d.offsetX, d.y - d.offsetY);
    translate(d.node, base, bounds.project(d.point));
    if (view.scroll !== scrollBefore) d.frame = requestAnimationFrame(() => draw(d));
  }

  function start(event) {
    const node = event.target.closest('[data-home="recentGroup"]') || event.target.closest('[data-home]');
    if (!node || !event.isPrimary || event.button !== 0 || drag.current || node.closest('.modal-backdrop')) return;
    event.preventDefault();
    event.stopPropagation();
    const key = node.dataset.home;
    const rect = node.getBoundingClientRect();
    const main = root.current;
    node.setPointerCapture(event.pointerId);
    node.dataset.dragging = main.dataset.dragging = 'true';
    drag.current = { node, main, key, pointer:event.pointerId, pinned:key === 'statistics', original:positions[key],
      offsetX:event.clientX - rect.left, offsetY:event.clientY - rect.top, x:event.clientX, y:event.clientY };
  }
  function move(event) {
    const d = drag.current;
    if (!d || d.pointer !== event.pointerId) return;
    if (!d.point && Math.hypot(event.clientX - d.x,event.clientY - d.y) < 4) return;
    d.x = event.clientX;
    d.y = event.clientY;
    cancelAnimationFrame(d.frame);
    draw(d);
  }
  function end(event) {
    if (drag.current?.pointer === event.pointerId) stop(event.type === 'pointerup');
  }
  return { ref:root, ...(moving && { 'data-moving':true, onPointerDownCapture:start, onPointerMoveCapture:move,
    onPointerUpCapture:end, onPointerCancelCapture:end, onLostPointerCapture:end }) };
}
