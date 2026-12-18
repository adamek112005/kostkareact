// While timing, use incoming positions and serial gaps. A pause alone isn't
// evidence of a lost turn and must never trigger a GATT write.
export function scheduleFaceletsRefresh(state, reason, { schedule = setTimeout, cancel = clearTimeout } = {}) {
  cancel(state.faceletsTimer);
  state.faceletsTimer = null;
  if (!state.connection || state.phase === 'running') return;
  const connection = state.connection;
  state.faceletsTimer = schedule(() => {
    state.faceletsTimer = null;
    if (state.connection !== connection || state.phase === 'running') return;
    void connection.send('REQUEST_FACELETS', { reason }).catch(() => {});
  }, reason === 'mismatch' ? 600 : 750);
}
