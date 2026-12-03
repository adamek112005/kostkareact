const MODULE_URL = 'https://esm.sh/gan-web-bluetooth';
const ADDRESS_KEY = 'gan_cube_mac';

export async function connectGan(onEvent) {
  if (!navigator.bluetooth) throw new Error('Web Bluetooth is unavailable. Use Chrome or Edge over HTTPS.');
  const { connectGanCube } = await import(/* @vite-ignore */ MODULE_URL);
  const connection = await connectGanCube(async (_device, fallback) => {
    let address = localStorage.getItem(ADDRESS_KEY) || '';
    if (fallback) {
      address = window.prompt('Enter the cube Bluetooth MAC address:', address)?.trim();
      if (address) localStorage.setItem(ADDRESS_KEY, address);
    }
    return address || null;
  });
  let closed = false;
  const subscription = connection.events$.subscribe(onEvent);
  const send = async type => { if (!closed) await connection.sendCubeCommand({ type }); };
  try { await send('REQUEST_FACELETS'); await send('REQUEST_BATTERY'); }
  catch (error) { subscription.unsubscribe(); connection.disconnect(); throw error; }
  const batteryTimer = setInterval(() => { send('REQUEST_BATTERY').catch(console.error); }, 60000);
  return {
    send,
    close() {
      if (closed) return;
      closed = true;
      clearInterval(batteryTimer);
      subscription.unsubscribe();
      connection.disconnect();
    },
  };
}
