import { createMacProvider, saveCube } from './cubeRegistry.js';

// The maintained fork retains the existing GAN API and handles multiple
// Gen4 moves in a single notification. The dependency is pinned in the lockfile.
const loadBluetoothModule = () => import('smartcube-web-bluetooth');

export async function connectGan(onEvent, { expectedDeviceId, onDiagnostic = () => {}, loadModule = loadBluetoothModule } = {}) {
  const record = (type, details = {}) => { try { onDiagnostic(type, details); } catch { /* Diagnostics must never affect the connection. */ } };
  if (!navigator.bluetooth) throw new Error('Web Bluetooth is unavailable. Use Chrome or Edge over HTTPS.');
  const { connectGanCube } = await loadModule();
  let selectedDevice = null;
  const connection = await connectGanCube(createMacProvider({ expectedDeviceId, onDevice: device => { selectedDevice = device; } }));
  let closed = false;
  // The driver can call disconnect itself (for example after a stalled move
  // buffer). A GATT disconnect event does not call this method. Record the
  // distinction without guessing which internal condition triggered it.
  try {
    const originalDisconnect = connection.disconnect;
    connection.disconnect = function (...args) {
      if (!closed) record('library_disconnect_requested');
      return originalDisconnect.apply(this, args);
    };
  } catch { record('disconnect_source_unavailable'); }
  const subscription = connection.events$.subscribe({
    next: onEvent,
    error: error => record('transport_error', { error: error?.name || 'Error' }),
    complete: () => record('transport_complete'),
  });
  const send = async type => {
    if (closed) return;
    record('command', { command: type });
    try { await connection.sendCubeCommand({ type }); }
    catch (error) { record('command_failed', { command: type, error: error?.name || 'Error' }); throw error; }
  };
  try { await send('REQUEST_FACELETS'); await send('REQUEST_BATTERY'); }
  catch (error) { closed = true; subscription.unsubscribe(); connection.disconnect(); throw error; }
  if (selectedDevice) saveCube(selectedDevice, connection.deviceMAC);
  const batteryTimer = setInterval(() => { send('REQUEST_BATTERY').catch(console.error); }, 60000);
  return {
    send,
    deviceName: connection.deviceName,
    close(reason = 'unspecified') {
      if (closed) return;
      record('transport_close', { reason });
      closed = true;
      clearInterval(batteryTimer);
      subscription.unsubscribe();
      connection.disconnect();
    },
  };
}
