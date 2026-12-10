import { createMacProvider, saveCube } from './cubeRegistry.js';

const MODULE_URL = 'https://esm.sh/gan-web-bluetooth';

export async function connectGan(onEvent, { expectedDeviceId, onDiagnostic = () => {} } = {}) {
  const record = (type, details = {}) => { try { onDiagnostic(type, details); } catch { /* Diagnostics must never affect the connection. */ } };
  if (!navigator.bluetooth) throw new Error('Web Bluetooth is unavailable. Use Chrome or Edge over HTTPS.');
  const { connectGanCube } = await import(/* @vite-ignore */ MODULE_URL);
  let selectedDevice = null;
  const connection = await connectGanCube(createMacProvider({ expectedDeviceId, onDevice: device => { selectedDevice = device; } }));
  let closed = false;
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
  catch (error) { subscription.unsubscribe(); connection.disconnect(); throw error; }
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
