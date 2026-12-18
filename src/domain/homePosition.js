const clamp = (v, max) => Math.min(Math.max(0, v), Math.max(0, max));

// X uses the available width after subtracting the element, so the right edge
// stays reachable after rotation. Y is a page coordinate except for the fixed bar.
export function positionBounds(rect, viewport, pinned) {
  const { width, height, scroll, left, right, top, bottom } = viewport;
  const dx = Math.max(0, width - left - right - rect.width);
  const dy = Math.max(0, height - top - bottom - rect.height);
  return {
    capture(x,y) {
      // A long section can extend below the fold. Keep the grabbed row
      // under the pointer while scrolling instead of snapping its header to it.
      const offset = !pinned && rect.height > height - top - bottom
        ? clamp(y + scroll - top, viewport.pageHeight - top - bottom - rect.height) - scroll
        : clamp(y - top, dy);
      return { x: dx ? clamp(x - left, dx) / dx : 0, y: pinned ? (dy ? offset / dy : 0) : offset + scroll };
    },
    project(point) {
      return {
        x: left + clamp(point.x * dx, dx),
        y: top + (pinned ? clamp(point.y * dy, dy) : clamp(point.y, Math.max(height,viewport.pageHeight) - top - bottom - rect.height) - scroll),
      };
    },
  };
}

export function setPosition(profile, key, point) {
  const positions = { ...profile.home.positions };
  if (point) positions[key] = point;
  else delete positions[key];
  return { ...profile, home: { ...profile.home, positions } };
}
