// Inspect metadata only: no packets, device names, IDs or MAC addresses are logged.
// Some models expose neither characteristic nor raw command method; their
// existing transport remains untouched in that case.
export function monitorCubeTransport(connection, device, record, now = () => performance.now()) {
  let notifications = 0, lastNotification = null, historyStarted = 0, historyFailed = 0, historyCoalesced = 0;
  let lastHistory = null, closed = false;
  const pendingHistory = new Map();
  const snapshot = () => ({
    rawNotifications: notifications,
    sinceRawNotificationMs: lastNotification === null ? null : Math.max(0, Math.round(now() - lastNotification)),
    historyStarted, historyFailed, historyCoalesced, historyInFlight: pendingHistory.size,
    sinceHistoryMs: lastHistory === null ? null : Math.max(0, Math.round(now() - lastHistory)),
  });
  const notify = () => { notifications++; lastNotification = now(); };
  const disconnected = () => { if (!closed) record('bluetooth_link_disconnected', snapshot()); };
  const characteristic = connection?.stateCharacteristic;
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
        catch (error) { historyFailed++; throw error; }
        const promise = Promise.resolve(result).catch(error => { historyFailed++; throw error; }).finally(() => {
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
    close() {
      closed = true;
      try { characteristic?.removeEventListener?.('characteristicvaluechanged', notify); } catch { /* Optional diagnostics. */ }
      try { device?.removeEventListener?.('gattserverdisconnected', disconnected); } catch { /* Optional diagnostics. */ }
      try { if (wrappedSend && connection.sendCommandMessage === wrappedSend) connection.sendCommandMessage = originalSend; } catch { /* Connection is closing. */ }
    },
  };
}
