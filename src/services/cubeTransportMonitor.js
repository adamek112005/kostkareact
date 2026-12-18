// Inspect metadata only: no packets, device names, IDs or MAC addresses are logged.
// Some models expose neither characteristic nor raw command method; their
// existing transport remains untouched in that case.
export function monitorCubeTransport(connection, device, record, now = () => performance.now(), onDisconnect = () => {}) {
  let notifications = 0, lastNotification = null, historyStarted = 0, historyFailed = 0, historyCoalesced = 0;
  let lastHistory = null, closed = false, maxBridgeDelayMs = 0, gattStatus = null, linkSource = null;
  let signal = null, battery = null, readingSignal = false;
  const age = sample => sample ? Math.max(0, Math.round(now() - sample.at)) : null;
  const pendingHistory = new Map();
  const snapshot = () => ({
    rawNotifications: notifications,
    maxBridgeDelayMs, gattStatus, linkSource,
    rssiDbm: signal?.value ?? null, rssiAgeMs: age(signal),
    batteryLevel: battery?.value ?? null, batteryAgeMs: age(battery),
    sinceRawNotificationMs: lastNotification === null ? null : Math.max(0, Math.round(now() - lastNotification)),
    historyStarted, historyFailed, historyCoalesced, historyInFlight: pendingHistory.size,
    sinceHistoryMs: lastHistory === null ? null : Math.max(0, Math.round(now() - lastHistory)),
  });
  const notify = event => {
    notifications++; lastNotification = now();
    const delay = event?.bridgeDelayMs;
    if (Number.isFinite(delay)) maxBridgeDelayMs = Math.max(maxBridgeDelayMs, Math.round(delay));
    if (event?.target?.value?.byteLength < 16) record('packet_rejected', { reason: 'short_frame' });
  };
  const disconnected = event => {
    gattStatus = Number.isInteger(event?.status) ? event.status : null;
    linkSource = event?.source === 'local' ? 'local' : 'bluetooth';
    if (closed) return;
    record('bluetooth_link_disconnected', snapshot());
    // Driver teardown may be waiting on an outstanding GATT operation.
    // Notify the timer immediately, without awaiting that callback.
    onDisconnect(linkSource);
  };
  const characteristic = connection?.stateCharacteristic || connection?.chrGyroNotify;
  try { characteristic?.addEventListener?.('characteristicvaluechanged', notify); } catch { /* Optional diagnostics. */ }
  try { device?.addEventListener?.('gattserverdisconnected', disconnected); } catch { /* Optional diagnostics. */ }

  // Gen3/Gen4 may request the identical missing history repeatedly while the
  // first write is still queued. Share only identical in-flight writes; after
  // completion the driver's normal retry logic remains unchanged.
  let originalSend;
  let wrappedSend;
  try {
    originalSend = connection?.sendCommandMessage;
    if (typeof originalSend === 'function') {
      wrappedSend = function (message, ...args) {
        const history = message instanceof Uint8Array &&
          ((message[0] === 0x68 && message[1] === 0x03) || (message[0] === 0xD1 && message[1] === 0x04));
        if (!history || closed) return originalSend.call(this, message, ...args);
        const key = Array.from(message).join(',');
        const existing = pendingHistory.get(key);
        if (existing) { historyCoalesced++; return existing; }
        historyStarted++;
        lastHistory = now();
        let result;
        try { result = originalSend.call(this, message, ...args); }
        catch (error) { historyFailed++; record('history_write_failed', snapshot()); throw error; }
        const promise = Promise.resolve(result).catch(error => {
          historyFailed++; record('history_write_failed', snapshot()); throw error;
        }).finally(() => {
          if (pendingHistory.get(key) === promise) pendingHistory.delete(key);
        });
        pendingHistory.set(key, promise);
        return promise;
      };
      connection.sendCommandMessage = wrappedSend;
    }
  } catch { record('transport_monitor_unavailable', { part: 'history_writes' }); }

  return {
    snapshot,
    batteryReceived(level) {
      if (!closed && Number.isFinite(level) && level >= 0 && level <= 100) battery = { value: level, at: now() };
    },
    async sampleSignal() {
      const gatt = device?.gatt;
      if (closed || linkSource || readingSignal || pendingHistory.size || !gatt?.connected || typeof gatt.readRssi !== 'function') return;
      readingSignal = true;
      try {
        const value = await gatt.readRssi();
        if (closed || linkSource || !gatt.connected || !Number.isInteger(value) || value < -127 || value > 20) return;
        signal = { value, at: now() };
        record('signal_sample', { rssiDbm: value });
      } catch {
        if (!closed && !linkSource) record('signal_sample_failed');
      } finally { readingSignal = false; }
    },
    close() {
      closed = true;
      try { characteristic?.removeEventListener?.('characteristicvaluechanged', notify); } catch { /* Optional diagnostics. */ }
      try { device?.removeEventListener?.('gattserverdisconnected', disconnected); } catch { /* Optional diagnostics. */ }
      try { if (wrappedSend && connection.sendCommandMessage === wrappedSend) connection.sendCommandMessage = originalSend; } catch { /* Connection is closing. */ }
    },
  };
}
