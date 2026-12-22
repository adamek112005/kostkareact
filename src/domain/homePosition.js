const clamp = (v, max) => Math.min(Math.max(0, v), Math.max(0, max));

// X uses the available width after subtracting the element, so the right edge
// stays reachable after rotation. Y is a page coordinate except for the fixed bar.
export function positionBounds(rect, viewport, pinned) {
  const { width, height, scroll, left, right, top, bottom } = viewport;
  // Temporary notifications push the layout down without changing saved coordinates.
  const shift = pinned ? 0 : viewport.noticeHeight ?? 0;
  const dx = Math.max(0, width - left - right - rect.width);
  const dy = Math.max(0, height - top - bottom - rect.height);
  return {
    capture(x,y) {
      // A long section can extend below the fold. Keep the grabbed row
      // under the pointer while scrolling instead of snapping its header to it.
      const offset = !pinned && rect.height > height - top - bottom
        ? clamp(y + scroll - top, viewport.pageHeight - top - bottom - rect.height) - scroll
        : clamp(y - top, dy);
      return { x: dx ? clamp(x - left, dx) / dx : 0, y: pinned ? (dy ? offset / dy : 0) : Math.max(0, offset + scroll - shift) };
    },
    project(point) {
      return {
        x: left + clamp(point.x * dx, dx),
        y: top + (pinned ? clamp(point.y * dy, dy) : shift + clamp(point.y, Math.max(height,viewport.pageHeight - shift) - top - bottom - rect.height) - scroll),
      };
    },
  };
}

export function setPosition(profile, key, point) {
  const positions = { ...profile.home.positions };
  if (point) positions[key] = { ...positions[key], ...point };
  else delete positions[key];
  return { ...profile, home: { ...profile.home, positions } };
}

// Store ratios, so the same layout can follow the responsive base size.
// Only summary tiles can stretch independently. Other graphics stay proportional.
export function normalizeScale(key, point) {
  if (!Number.isFinite(point?.scaleX) || point.scaleX <= 0) return {};
  const tile = key.startsWith('tile-');
  const limit = value => Math.max(0.6, Math.min(tile ? 3 : 2, value));
  const scaleX = limit(point.scaleX);
  const scaleY = tile && Number.isFinite(point.scaleY) && point.scaleY > 0 ? limit(point.scaleY) : scaleX;
  return scaleX === 1 && scaleY === 1 ? {} : { scaleX, scaleY };
}

export function fitScale(key, base, view, point, anchor) {
  const { scaleX = 1, scaleY = 1 } = normalizeScale(key, point);
  const width = view.width - view.right - Math.max(view.left, anchor?.left ?? 0);
  const height = view.height - view.bottom - Math.max(view.top, anchor?.top ?? 0);
  const maxX = Math.max(0.6, width / base.width);
  // Long lists can scroll. Do not shrink them to fit a single screen.
  const maxY = key === 'recentGroup' ? Infinity : Math.max(0.6, height / base.height);
  if (key.startsWith('tile-')) return { scaleX:Math.min(scaleX,maxX), scaleY:Math.min(scaleY,maxY) };
  const scale = Math.min(scaleX,maxX,maxY);
  return { scaleX:scale, scaleY:scale };
}

export function resizeFromCorner(key, base, start, view, dx, dy) {
  const w = start.width, h = start.height;
  const factor = 1 + (dx*w + dy*h) / (w*w + h*h);
  const requested = key.startsWith('tile-')
    ? { scaleX:(w+dx)/base.width, scaleY:(h+dy)/base.height }
    : { scaleX:factor*w/base.width };
  return fitScale(key, base, view, {
    scaleX:Math.max(0.6,requested.scaleX), scaleY:Math.max(0.6,requested.scaleY ?? 1),
  }, start);
}
