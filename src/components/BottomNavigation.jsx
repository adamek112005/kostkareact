import HomeIcon from './HomeIcon.jsx';

// Tangent circular shoulders keep the gap around the button constant at every size.
function TimerNotch({ size }) {
  const radius = size / 2 + 5;
  const shoulder = 24;
  const distance = radius + shoulder;
  const dx = Math.sqrt(distance ** 2 - (distance - 37) ** 2);
  const x = dx * radius / distance;
  const y = 0.5 + shoulder * 37 / distance;
  const curve = `M-80 .5 H${-dx} A24 24 0 0 1 ${-x} ${y} A${radius} ${radius} 0 0 0 ${x} ${y} A24 24 0 0 1 ${dx} .5 H80`;
  return <svg className="nav-notch" viewBox="-80 0 160 40" aria-hidden="true">
    <path d={curve + ' V40 H-80 Z'} fill="var(--nav-bg)" />
    <path d={curve} stroke="var(--border)" fill="none" />
  </svg>;
}

export default function BottomNavigation({ size, statistics = false, training = false, onTraining, onStatistics, statsIcon, statsLabel }) {
  function goHome() {
    if (statistics || training) history.back();
    else window.scrollTo({ top: 0 });
  }

  return <nav className="bottom-nav" aria-label="Main navigation" style={{ '--nav-disc': size + 'px' }}>
    <TimerNotch size={size} />
    <div className="bottom-nav-items">
      <button type="button" className="nav-statistics" aria-current={statistics ? 'page' : undefined}
        onClick={statistics ? event => event.currentTarget.closest('.stats-overlay').scrollTo({ top: 0 }) : onStatistics}>
        <HomeIcon name={statsIcon ?? 'Bars'} />
        {statsLabel || 'Statistics'}
      </button>
      <button type="button" className="nav-timer" aria-current={!statistics && !training ? 'page' : undefined} onClick={goHome}>
        <span><svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="13.5" r="8.5" />
          <path d="M10 2h4M12 2v3M12 13.5l3-3M18 7.5l2-2" />
        </svg></span>
        Timer
      </button>
      <button type="button" className="nav-training" aria-current={training ? 'page' : undefined} onClick={onTraining}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="13" r="9" /><circle cx="11" cy="13" r="5" />
          <path d="M11 13l9-9m-4 4V5l3-3v3h3l-3 3z" />
        </svg>
        Training
      </button>
    </div>
  </nav>;
}
