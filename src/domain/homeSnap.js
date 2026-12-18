import { positionBounds } from './homePosition.js';

// Work in viewport pixels, including CSS zoom and the current scroll offset.
// Convert to the profile's coordinate system only after choosing the guides.
function snapAxis({ start, size, extent, peers, origin, dimension, tolerance, previous, min, max }) {
  const middle = (extent - size) / 2;
  // Give the viewport priority even if another alignment is slightly nearer.
  if (middle >= min && middle <= max && Math.abs(start - middle) <= tolerance) {
    return { start:middle, line:extent / 2 };
  }
  let best = null;
  function consider(line, offset) {
    if (line < 0 || line > extent) return;
    const target = line - offset;
    if (target < min || target > max) return;
    const distance = Math.abs(start - target);
    // A small release margin avoids flickering between nearby guides.
    const score = distance - (previous === line ? 2 : 0);
    if (score <= tolerance && (!best || score < best.score)) best = { start:target, line, score };
  }
  for (const peer of peers) {
    const near = peer[origin], length = peer[dimension], far = near + length;
    consider(near + length / 2, size / 2);
    consider(near, 0);
    consider(far, size);
    consider(near, size);
    consider(far, 0);
  }
  return best;
}

export function snapDrag(rect, view, peers, { x, y, pinned = false, touch = false, previous = {} }) {
  const bounds = positionBounds(rect, view, pinned);
  const visible = peers.filter(r => r.width > 0 && r.height > 0 &&
    r.left < view.width && r.top < view.height && r.left + r.width > 0 && r.top + r.height > 0);
  const tolerance = touch ? 9 : 6;
  const min = bounds.project(bounds.capture(-Infinity, -Infinity));
  const max = bounds.project(bounds.capture(Infinity, Infinity));
  const horizontal = snapAxis({
    start:x, size:rect.width, extent:view.width, origin:'left', dimension:'width',
    peers:visible, tolerance, previous:previous.x, min:min.x, max:max.x,
  });
  const vertical = snapAxis({
    start:y, size:rect.height, extent:view.height, origin:'top', dimension:'height',
    peers:visible, tolerance, previous:previous.y, min:min.y, max:max.y,
  });
  const point = bounds.capture(horizontal?.start ?? x, vertical?.start ?? y);
  const target = bounds.project(point);
  const guides = { x:horizontal?.line, y:vertical?.line };
  return { point, target, guides };
}
