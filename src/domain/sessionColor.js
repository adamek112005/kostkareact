export function hexColor(value) {
  if (typeof value !== 'string' || !/^#?[\da-f]{6}$/i.test(value.trim())) return null;
  return '#' + value.trim().replace('#','').toLowerCase();
}

export function toHSV(hex) {
  const [r,g,b] = hex.slice(1).match(/../g).map(pair=>parseInt(pair,16)/255);
  const v = Math.max(r,g,b);
  const delta = v - Math.min(r,g,b);
  const sector = !delta ? 0 : v===r ? (g-b)/delta : v===g ? 2+(b-r)/delta : 4+(r-g)/delta;
  return { h:(sector*60+360)%360, s:v ? delta/v : 0, v };
}

export function toHex({h,s,v}) {
  const channel = offset => {
    const k = (offset+h/60)%6;
    const intensity = v*(1-s*Math.max(0,Math.min(k,4-k,1)));
    return Math.round(255*intensity).toString(16).padStart(2,'0');
  };
  return '#'+channel(5)+channel(3)+channel(1);
}
