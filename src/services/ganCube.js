import { createMacProvider, saveCube } from './cubeRegistry.js';
import { monitorCubeTransport } from './cubeTransportMonitor.js';
import { installGanMoveStream } from './ganMoveStream.js';

// The maintained fork retains the existing GAN API and handles multiple
// Gen4 moves in a single notification. The dependency is pinned in the lockfile.
const loadBluetoothModule = () => import('smartcube-web-bluetooth');

export async function connectGan(onEvent, { expectedDeviceId, reconnect = false, onDiagnostic = () => {}, isSolving = () => false, loadModule = loadBluetoothModule, scheduleInterval = setInterval, cancelInterval = clearInterval } = {}) {
  const record = (type, details = {}) => { try { onDiagnostic(type, details); } catch { /* Diagnostics must never affect the connection. */ } };
  if (!navigator.bluetooth) throw new Error('Web Bluetooth is unavailable. Use Chrome or Edge over HTTPS.');
  const { connectGanCube } = await loadModule();
  let selectedDevice = null;
  const setPreferredDevice = navigator.bluetooth.setPreferredDevice?.bind(navigator.bluetooth);
  if (setPreferredDevice) setPreferredDevice(expectedDeviceId || null, reconnect);
  let connection;
  try { connection = await connectGanCube(createMacProvider({ expectedDeviceId, ...(reconnect && { prompt: () => null }), onDevice: device => { selectedDevice = device; } })); }
  catch (error) {
    if (reconnect) navigator.bluetooth.abortCachedReconnect?.();
    throw error;
  }
  finally { if (setPreferredDevice) setPreferredDevice(null); }
  const device = selectedDevice || connection.device;
  let closed = false, disconnectSource = null, stream;
  try { stream = installGanMoveStream(connection, record); }
  catch (error) { await connection.disconnect(); throw error; }
  let lastEventAt = null, positionReady = false, startupTimer;
  let nextCommandId = 0;
  const activeCommands = new Map();
  const now = () => globalThis.performance?.now?.() ?? Date.now();
  const monitor = monitorCubeTransport(connection, device, record, now, reportDisconnect);
  const context = () => ({
    gattConnected: typeof device?.gatt?.connected === 'boolean' ? device.gatt.connected : null,
    visibility: globalThis.document?.visibilityState || 'unavailable',
    activeCommands: activeCommands.size,
    sinceLastEventMs: lastEventAt === null ? null : Math.max(0, Math.round(now() - lastEventAt)),
    ...monitor.snapshot(),
  });
  // Error text can contain device identifiers; never include MAC addresses or
  // the Bluetooth device ID/name in the exported diagnostics.
  const errorMessage = error => {
    let message = typeof error?.message === 'string' ? error.message : '';
    for (const identifier of [device?.id, device?.name, connection.deviceMAC]) {
      if (typeof identifier === 'string' && identifier) message = message.split(identifier).join('[redacted]');
    }
    return message.replace(/\b(?:[\da-f]{2}[:-]){5}[\da-f]{2}\b/gi, '[redacted]').slice(0, 120);
  };
  // The driver can call disconnect itself (for example after a stalled move
  // buffer). A GATT disconnect event does not call this method. Record the
  // distinction without guessing which internal condition triggered it.
  try {
    const originalDisconnect = connection.disconnect;
    connection.disconnect = function (...args) {
      if (!closed) { disconnectSource = 'driver'; record('library_disconnect_requested', context()); }
      return originalDisconnect.apply(this, args);
    };
  } catch { record('disconnect_source_unavailable'); }
  let disconnectReported = false;
  function reportDisconnect(reason) {
    if (closed || disconnectReported) return;
    disconnectReported = true;
    clearTimeout(startupTimer);
    disconnectSource ||= reason;
    record('gatt_disconnect_event', { ...context(), source: disconnectSource });
    onEvent({ type: 'DISCONNECT', reason: disconnectSource });
  }
  const subscription = connection.events$.subscribe({
    next: event => {
      if (closed || disconnectReported) return;
      if (event?.type === 'DISCONNECT') { reportDisconnect('bluetooth'); return; }
      if (event?.type === 'BATTERY') monitor.batteryReceived(event.batteryLevel);
      lastEventAt = now();
      if (!positionReady && (event?.type === 'FACELETS' || event?.type === 'MOVE')) {
        positionReady = true;
        clearTimeout(startupTimer);
      }
      // The polling protocol always reports snapshot serial 0, even when
      // the turn counter is unrelated. Do not infer a 255 -> 0 gap.
      onEvent(stream.generation === 1 && event?.type === 'FACELETS' ? { ...event, serial: null } : event);
    },
    error: error => { record('transport_error', { error: error?.name || 'Error', message: errorMessage(error), ...context() }); reportDisconnect('transport_error'); },
    complete: () => { if (!closed && !disconnectSource) { record('transport_complete', context()); reportDisconnect('transport_complete'); } },
  });
  const send = async (type, { reason = 'unspecified' } = {}) => {
    if (closed) return;
    const id = ++nextCommandId;
    const started = now();
    activeCommands.set(id, type);
    record('command', { command: type, reason, commandId: id, ...context() });
    try {
      await connection.sendCubeCommand({ type });
      if (type === 'REQUEST_RESET') stream.reset?.();
      record('command_completed', { command: type, reason, commandId: id, durationMs: Math.max(0, Math.round(now() - started)), ...context() });
    }
    catch (error) {
      record('command_failed', { command: type, reason, commandId: id, durationMs: Math.max(0, Math.round(now() - started)), error: error?.name || 'Error', message: errorMessage(error), ...context() });
      throw error;
    } finally { activeCommands.delete(id); }
  };
  // Gen2–4 drop move notifications until the first position is decoded.
  // A completed GATT write alone does not confirm that the reply arrived.
  const checkStartup = (attempt = 0) => {
    if (closed || disconnectReported || positionReady || !stream.generation || stream.generation === 1) return;
    startupTimer = setTimeout(async () => {
      if (closed || disconnectReported || positionReady || isSolving()) return;
      if (attempt === 2) {
        record('position_missing', context());
        onEvent({ type: 'POSITION_MISSING' });
        return;
      }
      await send('REQUEST_FACELETS', { reason: 'initial_position_retry' }).catch(() => {});
      checkStartup(attempt + 1);
    }, [600, 1200, 1800][attempt]);
  };
  try {
    await send('REQUEST_FACELETS', { reason: 'connect' });
    // Lack of battery telemetry must not tear down a working move stream.
    await send('REQUEST_BATTERY', { reason: 'connect' }).catch(() => {});
    if (disconnectSource || device?.gatt?.connected === false) throw new Error('Cube disconnected during setup.');
  }
  catch (error) {
    closed = true; monitor.close(); subscription.unsubscribe();
    try { await connection.disconnect(); } catch { /* Preserve the original setup failure. */ }
    throw error;
  }
  checkStartup();
  if (selectedDevice) saveCube(selectedDevice, connection.deviceMAC);
  const batteryTimer = scheduleInterval(() => {
    if (closed || disconnectReported || stream.generation === 1) return; // Gen1 polls its own battery.
    if (isSolving()) { record('battery_request_deferred', { reason: 'solve_in_progress' }); return; }
    void send('REQUEST_BATTERY', { reason: 'periodic' }).catch(() => {});
  }, 60000);
  // Use Android's connected-link measurement, never a cached scan reading.
  // Browsers without the native bridge simply have no RSSI data.
  let signalTimer;
  if (typeof device?.gatt?.readRssi === 'function') {
    const sample = () => {
      if (!closed && !disconnectReported && !isSolving() && !activeCommands.size && !globalThis.document?.hidden) {
        void monitor.sampleSignal();
      }
    };
    sample();
    signalTimer = scheduleInterval(sample, 15000);
  }
  return {
    send,
    transportStats: monitor.snapshot,
    requestHistory: stream.requestHistory,
    reconnectDeviceId: navigator.bluetooth.supportsCachedReconnect && device?.id ? device.id : null,
    deviceName: connection.deviceName,
    close(reason = 'unspecified') {
      if (closed) return;
      record('transport_close', { reason, ...context() });
      closed = true;
      clearTimeout(startupTimer);
      cancelInterval(batteryTimer);
      if (signalTimer != null) cancelInterval(signalTimer);
      monitor.close();
      subscription.unsubscribe();
      try { void Promise.resolve(connection.disconnect()).catch(() => {}); }
      catch { /* Continue with direct GATT cleanup on page exit. */ }
      // On page exit an async driver teardown may be suspended. Disconnect
      // the underlying GATT link synchronously when the browser exposes it.
      if (reason === 'pagehide') {
        try {
          if (device?.gatt?.connected) device.gatt.disconnect();
        } catch { /* The browser may already have closed the link. */ }
      }
    },
  };
}
