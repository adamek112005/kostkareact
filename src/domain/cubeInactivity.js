export function createCubeInactivityController({ onWarning, onExpire, now = Date.now, schedule = setTimeout, cancel = clearTimeout, idleMs = 120000, warningMs = 15000 }) {
  let active = false, warning = false, idleTimer = null, expiryTimer = null, deadline = 0;

  function stop() {
    active = false;
    warning = false;
    cancel(idleTimer);
    cancel(expiryTimer);
    idleTimer = expiryTimer = null;
  }
  function expire() {
    if (!active || !warning) return;
    stop();
    onExpire();
  }
  function check() {
    if (!active || !warning) return;
    const remaining = Math.ceil((deadline - now()) / 1000);
    if (remaining <= 0) expire();
    else onWarning(remaining);
  }
  function warn() {
    if (!active || warning) return;
    warning = true;
    deadline = now() + warningMs;
    onWarning(Math.ceil(warningMs / 1000));
    expiryTimer = schedule(expire, warningMs);
  }
  function activity() {
    if (!active || warning) return;
    cancel(idleTimer);
    idleTimer = schedule(warn, idleMs);
  }
  function confirm() {
    if (!active || !warning) return;
    if (now() >= deadline) { expire(); return; }
    cancel(expiryTimer);
    expiryTimer = null;
    warning = false;
    onWarning(null);
    activity();
  }
  function start() { stop(); active = true; activity(); }
  return { start, stop, activity, confirm, check };
}
