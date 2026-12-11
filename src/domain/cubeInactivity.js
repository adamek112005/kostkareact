export function createCubeInactivityController({ onWarning, onExpire, now = Date.now, schedule = setTimeout, cancel = clearTimeout, isVisible = () => true, idleMs = 120000, warningMs = 15000 }) {
  let active = false, warning = false, idleTimer = null, expiryTimer = null, idleDeadline = 0, deadline = 0;

  function stop() {
    active = false;
    warning = false;
    cancel(idleTimer);
    cancel(expiryTimer);
    idleTimer = expiryTimer = null;
    idleDeadline = deadline = 0;
  }
  function expire() {
    if (!active || !warning) return;
    stop();
    onExpire();
  }
  function check() {
    if (!active) return;
    if (!warning && now() >= idleDeadline) { warn(); return; }
    if (warning && !isVisible()) { expire(); return; }
    if (!active || !warning) return;
    const remaining = Math.ceil((deadline - now()) / 1000);
    if (remaining <= 0) expire();
    else onWarning(remaining);
  }
  function warn() {
    if (!active || warning) return;
    if (now() < idleDeadline) {
      idleTimer = schedule(warn, idleDeadline - now());
      return;
    }
    warning = true;
    // A warning cannot be answered while the page is in the background.
    if (!isVisible()) { expire(); return; }
    deadline = idleDeadline + warningMs;
    const remaining = deadline - now();
    if (remaining <= 0) { expire(); return; }
    onWarning(Math.ceil(remaining / 1000));
    expiryTimer = schedule(expire, remaining);
  }
  function activity() {
    if (!active) return;
    if (warning) { check(); return; }
    // A backgrounded page may resume before its delayed timer callback runs.
    if (idleDeadline && now() >= idleDeadline) { check(); return; }
    cancel(idleTimer);
    idleDeadline = now() + idleMs;
    idleTimer = schedule(warn, idleMs);
  }
  function confirm() {
    check();
    if (!active || !warning) return;
    if (now() >= deadline) { expire(); return; }
    cancel(expiryTimer);
    expiryTimer = null;
    warning = false;
    idleDeadline = 0;
    onWarning(null);
    activity();
  }
  function start() { stop(); active = true; activity(); }
  return { start, stop, activity, confirm, check };
}
