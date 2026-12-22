import HomeIcon from './HomeIcon.jsx';

export default function BottomNavigation({ statistics = false, training = false, onTraining, onStatistics, statsProps, statsIcon, statsLabel }) {
  function goHome() {
    if (statistics || training) history.back();
    else window.scrollTo({ top: 0 });
  }

  return <nav className="bottom-nav" aria-label="Main navigation">
    <div className="bottom-nav-items">
      <button type="button" {...statsProps} className="nav-statistics" aria-current={statistics ? 'page' : undefined}
        onClick={statistics ? event => event.currentTarget.closest('.stats-overlay').scrollTo({ top: 0 }) : onStatistics}>
        <HomeIcon name={statsIcon ?? 'Bars'} />
        {statsLabel || 'Statistics'}
      </button>
      <button type="button" className="nav-timer" aria-current={!statistics && !training ? 'page' : undefined} onClick={goHome}>
        <span><svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="13.5" r="8.5" />
          <path d="M10 2h4M12 2v3M12 9v4.5l1 1M18 7.5l2-2" />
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
