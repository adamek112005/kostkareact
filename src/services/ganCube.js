import { createMacProvider, saveCube } from './cubeRegistry.js';

const MODULE_URL = 'https://esm.sh/gan-web-bluetooth';

export async function connectGan(onEvent, { expectedDeviceId } = {}) {
  if (!navigator.bluetooth) throw new Error('Web Bluetooth is unavailable. Use Chrome or Edge over HTTPS.');
  const { connectGanCube } = await import(/* @vite-ignore */ MODULE_URL);
  let selectedDevice = null;
  const connection = await connectGanCube(createMacProvider({ expectedDeviceId, onDevice: device => { selectedDevice = device; } }));
  let closed = false;
  const subscription = connection.events$.subscribe(onEvent);
  const send = async type => { if (!closed) await connection.sendCubeCommand({ type }); };
  try { await send('REQUEST_FACELETS'); await send('REQUEST_BATTERY'); }
  catch (error) { subscription.unsubscribe(); connection.disconnect(); throw error; }
  if (selectedDevice) saveCube(selectedDevice, connection.deviceMAC);
  const batteryTimer = setInterval(() => { send('REQUEST_BATTERY').catch(console.error); }, 60000);
  return {
    send,
    deviceName: connection.deviceName,
    close() {
      if (closed) return;
      closed = true;
      clearInterval(batteryTimer);
      subscription.unsubscribe();
      connection.disconnect();
    },
  };
}
