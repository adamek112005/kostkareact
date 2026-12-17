// Convert the library's host and cube timestamps into the timer's monotonic clock.
// A recovered event can lack a host timestamp; its cube-clock delta is an estimate.
export function moveEventTime(event, receivedAt, previousAt, previousCubeTime) {
  const last = Number.isFinite(previousAt) ? previousAt : 0;
  const cubeTime = Number.isFinite(event.cubeTimestamp) ? event.cubeTimestamp : null;
  const recovered = !Number.isFinite(event.localTimestamp) || event.localTimestamp < 0 || event.localTimestamp > receivedAt + 1000 || event.localTimestamp < receivedAt - 60000;
  let at = receivedAt;
  if (recovered && cubeTime !== null && Number.isFinite(previousCubeTime)) {
    const delta = cubeTime - previousCubeTime;
    if (delta >= 0 && delta <= 30000 && last > 0) at = Math.min(receivedAt, last + delta);
  } else if (!recovered && Number.isFinite(event.localTimestamp) && event.localTimestamp >= 0 && event.localTimestamp <= receivedAt + 1000 && event.localTimestamp >= receivedAt - 60000) {
    at = Math.min(receivedAt, event.localTimestamp);
  }
  return { at: Math.max(last, at), cubeTime, approximate: recovered };
}
