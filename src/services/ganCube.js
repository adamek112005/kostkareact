import { createMacProvider, saveCube } from './cubeRegistry.js';
import { monitorCubeTransport } from './cubeTransportMonitor.js';

// The maintained fork retains the existing GAN API and handles multiple
// Gen4 moves in a single notification. The dependency is pinned in the lockfile.
const loadBluetoothModule = () => import('smartcube-web-bluetooth');

export async function connectGan(onEvent, { expectedDeviceId, onDiagnostic = () => {}, isSolving = () => false, loadModule = loadBluetoothModule, scheduleInterval = setInterval, cancelInterval = clearInterval } = {}) {
  const record = (type, details = {}) => { try { onDiagnostic(type, details); } catch { /* Diagnostics must never affect the connection. */ } };
  if (!navigator.bluetooth) throw new Error('Web Bluetooth is unavailable. Use Chrome or Edge over HTTPS.');
  const { connectGanCube } = await loadModule();
  let selectedDevice = null;
  const setPreferredDevice = navigator.bluetooth.setPreferredDevice?.bind(navigator.bluetooth);
  if (setPreferredDevice) setPreferredDevice(expectedDeviceId || null);
  let connection;
  try { connection = await connectGanCube(createMacProvider({ expectedDeviceId, onDevice: device => { selectedDevice = device; } })); }
  finally { if (setPreferredDevice) setPreferredDevice(null); }
  let closed = false;
  let lastEventAt = null;
  let nextCommandId = 0;
  const activeCommands = new Map();
  const now = () => globalThis.performance?.now?.() ?? Date.now();
  const monitor = monitorCubeTransport(connection, selectedDevice || connection.device, record, now);
  const context = () => ({
    gattConnected: typeof selectedDevice?.gatt?.connected === 'boolean' ? selectedDevice.gatt.connected : null,
    visibility: globalThis.document?.visibilityState || 'unavailable',
    activeCommands: activeCommands.size,
    sinceLastEventMs: lastEventAt === null ? null : Math.max(0, Math.round(now() - lastEventAt)),
    ...monitor.snapshot(),
  });
  // Error text can contain device identifiers; never include MAC addresses or
  // the Bluetooth device ID/name in the exported diagnostics.
  const errorMessage = error => {
    let message = typeof error?.message === 'string' ? error.message : '';
    for (const identifier of [selectedDevice?.id, selectedDevice?.name, connection.deviceMAC]) {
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
      if (!closed) record('library_disconnect_requested', context());
      return originalDisconnect.apply(this, args);
    };
  } catch { record('disconnect_source_unavailable'); }
  const subscription = connection.events$.subscribe({
    next: event => {
      if (event?.type === 'DISCONNECT') record('gatt_disconnect_event', context());
      lastEventAt = now();
      onEvent(event);
    },
    error: error => record('transport_error', { error: error?.name || 'Error', message: errorMessage(error), ...context() }),
    complete: () => record('transport_complete', context()),
  });
  const send = async (type, { reason = 'unspecified' } = {}) => {
    if (closed) return;
    const id = ++nextCommandId;
    const started = now();
    activeCommands.set(id, type);
    record('command', { command: type, reason, commandId: id, ...context() });
    try {
      await connection.sendCubeCommand({ type });
      record('command_completed', { command: type, reason, commandId: id, durationMs: Math.max(0, Math.round(now() - started)), ...context() });
    }
    catch (error) {
      record('command_failed', { command: type, reason, commandId: id, durationMs: Math.max(0, Math.round(now() - started)), error: error?.name || 'Error', message: errorMessage(error), ...context() });
      throw error;
    } finally { activeCommands.delete(id); }
  };
  try { await send('REQUEST_FACELETS', { reason: 'connect' }); await send('REQUEST_BATTERY', { reason: 'connect' }); }
  catch (error) { closed = true; monitor.close(); subscription.unsubscribe(); connection.disconnect(); throw error; }
  if (selectedDevice) saveCube(selectedDevice, connection.deviceMAC);
  const batteryTimer = scheduleInterval(() => {
    if (closed) return;
    if (isSolving()) { record('battery_request_deferred', { reason: 'solve_in_progress' }); return; }
    void send('REQUEST_BATTERY', { reason: 'periodic' }).catch(() => {});
  }, 60000);
  return {
    send,
    deviceName: connection.deviceName,
    close(reason = 'unspecified') {
      if (closed) return;
      record('transport_close', { reason, ...context() });
      closed = true;
      cancelInterval(batteryTimer);
      monitor.close();
      subscription.unsubscribe();
      try { void Promise.resolve(connection.disconnect()).catch(() => {}); }
      catch { /* Continue with direct GATT cleanup on page exit. */ }
      // On page exit an async driver teardown may be suspended. Disconnect
      // the underlying GATT link synchronously when the browser exposes it.
      if (reason === 'pagehide') {
        try {
          const device = selectedDevice || connection.device;
          if (device?.gatt?.connected) device.gatt.disconnect();
        } catch { /* The browser may already have closed the link. */ }
      }
    },
  };
}
