// Routine snapshots are useful between solves, but add Bluetooth traffic during
// a solve. Recovery snapshots remain available when a mismatch is detected.
export function scheduleFaceletsRefresh(state, reason, { schedule = setTimeout, cancel = clearTimeout } = {}) {
  cancel(state.faceletsTimer);
  state.faceletsTimer = null;
  if (!state.connection || (reason === 'after_move' && state.phase === 'running')) return;
  const connection = state.connection;
  const silenceCheck = reason === 'move_silence';
  state.faceletsTimer = schedule(() => {
    state.faceletsTimer = null;
    if (state.connection !== connection || (reason === 'after_move' && state.phase === 'running')) return;
    if (silenceCheck && (state.phase !== 'running' || state.gap || state.needsReset || state.manual)) return;
    void connection.send('REQUEST_FACELETS', { reason }).catch(() => {});
  }, silenceCheck ? 1500 : reason === 'mismatch' ? 600 : 750);
}
