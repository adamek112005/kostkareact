const ink = '#111827';
const white = '#f8fafc';

function Eye({ x, y = 47, wide = false }) {
  return <><ellipse cx={x} cy={y} rx={wide ? 10 : 8} ry={wide ? 15 : 13} fill={ink} />
    <circle cx={x + 2} cy={y - 4} r={wide ? 3.5 : 3} fill={white} /></>;
}

function Expression({ mood }) {
  switch (mood) {
    case 'excited':
      return <>
        <Eye x={38} y={45} wide /><Eye x={82} y={45} wide />
        <path d="M29 22q9-8 18-3m26 0q9-5 18 3" fill="none" stroke={ink} strokeWidth="4" />
        <path d="M38 71q22 9 44 0q0 26-22 26T38 71" fill={ink} />
        <path d="M47 88q13-9 26 0q-5 6-13 6t-13-6" fill="#fb7185" />
        <path d="M14 30v10m-5-5h10m84-8v10m-5-5h10" stroke="#ffe05a" strokeWidth="3" />
      </>;
    case 'smile':
      return <path d="M28 52q10-17 20 0m24 0q10-17 20 0M37 74q23 25 46 0" fill="none" stroke={ink} strokeWidth="5.5" />;
    case 'sad':
      return <>
        <Eye x={39} y={51} /><Eye x={81} y={51} />
        <path d="M29 34l18-9m26 0l18 9M39 89q21-24 42 0" fill="none" stroke={ink} strokeWidth="5.5" />
        <path d="M93 58q10 13 0 17q-9-4 0-17" fill="#7dd3fc" />
      </>;
    case 'eye-roll':
      return <>
        <g fill={white} stroke={ink} strokeWidth="2.5"><ellipse cx="39" cy="47" rx="13" ry="15" /><ellipse cx="81" cy="47" rx="13" ry="15" /></g>
        <g className="cubert-rolling-eyes" fill={ink}><circle cx="39" cy="46" r="5.5" /><circle cx="81" cy="46" r="5.5" /></g>
        <path d="M43 81h34" stroke={ink} strokeWidth="5" />
      </>;
    case 'confused':
      return <>
        <Eye x={39} y={51} /><Eye x={81} y={43} wide />
        <path d="M29 32l18 4m25-14q9-6 18-5M43 84q7-12 17-5q10 7 17-3" fill="none" stroke={ink} strokeWidth="4.5" />
        <text x="100" y="46" fill={ink} fontFamily="system-ui, sans-serif" fontSize="18" fontWeight="800">?</text>
      </>;
    case 'yawning':
      return <>
        <path d="M27 50q11 11 22 0m22 0q11 11 22 0" fill="none" stroke={ink} strokeWidth="5" />
        <g className="cubert-yawn"><ellipse cx="60" cy="81" rx="14" ry="16" fill={ink} />
          <path d="M50 88q10-8 20 0q-10 10-20 0" fill="#fb7185" /></g>
      </>;
    case 'cool':
      return <>
        <path d="M19 36h36v11q0 15-18 15t-18-15zm46 0h36v11q0 15-18 15t-18-15z" fill={ink} />
        <path d="M12 37h96m-53 5h10M43 78q22 17 38-5" fill="none" stroke={ink} strokeWidth="5" />
        <path d="M27 50l10-9m35 11l11-11" stroke="#bce3ff" strokeWidth="3" />
      </>;
    case 'sleeping':
      return <>
        <path d="M27 51q11 10 22 0m22 0q11 10 22 0" fill="none" stroke={ink} strokeWidth="5" />
        <ellipse className="cubert-breath" cx="60" cy="80" rx="8" ry="6" fill={ink} />
        <g className="cubert-sleep-symbol" fontFamily="system-ui, sans-serif" fontWeight="800" fill={ink}>
          <text x="87" y="31" fontSize="14">z</text><text x="100" y="20" fontSize="19">Z</text>
        </g>
      </>;
    default:
      return <>
        <Eye x={39} /><Eye x={81} />
        <path className="cubert-smile" d="M37 74Q60 98 83 74" fill="none" stroke={ink} strokeWidth="6" />
        <ellipse className="cubert-mouth" cx="60" cy="79" rx="17" ry="10" fill={ink} />
      </>;
  }
}

export default function CubertFace({ mood, speaking, orientation }) {
  return <svg className={`cube3d-face-art${speaking && mood === 'happy' ? ' is-speaking' : ''}`} viewBox="0 0 120 120" aria-hidden="true"
    style={{ transform: `${orientation} translateZ(61px)` }} strokeLinecap="round" strokeLinejoin="round">
    <g fill="#fb7185" fillOpacity=".8"><circle cx="26" cy="68" r="6" /><circle cx="94" cy="68" r="6" /></g>
    <Expression mood={mood} />
  </svg>;
}
