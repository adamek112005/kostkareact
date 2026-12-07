const CUBES_KEY = 'cube_bluetooth_devices_v1';
const LEGACY_KEY = 'gan_cube_mac';
const unavailableStorage = { getItem: () => null, setItem: () => { throw new Error('Storage unavailable'); } };
function browserStorage() { try { return globalThis.localStorage || unavailableStorage; } catch { return unavailableStorage; } }

export function normalizeMac(value) {
  const hex = String(value || '').trim().replace(/[:-\s]/g, '');
  return /^[\da-f]{12}$/i.test(hex) ? hex.toUpperCase().match(/../g).join(':') : null;
}

export function readSavedCubes(storage = browserStorage()) {
  try {
    const data = JSON.parse(storage.getItem(CUBES_KEY) || '[]');
    if (!Array.isArray(data)) return [];
    return data.filter(cube => typeof cube?.id === 'string' && cube.id && normalizeMac(cube.mac))
      .map(cube => ({ id: cube.id, name: typeof cube.name === 'string' && cube.name.trim() ? cube.name : 'Smart cube', mac: normalizeMac(cube.mac) }));
  } catch { return []; }
}

export function saveCube(device, mac, storage = browserStorage()) {
  const normalized = normalizeMac(mac);
  if (!device?.id || !normalized) return false;
  const existing = readSavedCubes(storage);
  const cube = { id: device.id, name: device.name || existing.find(item => item.id === device.id)?.name || 'Smart cube', mac: normalized };
  try { storage.setItem(CUBES_KEY, JSON.stringify([...existing.filter(item => item.id !== cube.id), cube])); return true; }
  catch { return false; }
}

export function forgetCube(id, storage = browserStorage()) {
  try { storage.setItem(CUBES_KEY, JSON.stringify(readSavedCubes(storage).filter(cube => cube.id !== id))); return true; }
  catch { return false; }
}

export function createMacProvider({ expectedDeviceId, storage = browserStorage(), prompt = (...args) => globalThis.prompt(...args), onDevice = () => {} } = {}) {
  return async (device, fallback) => {
    if (expectedDeviceId && device.id !== expectedDeviceId) throw new Error('The cube selected in Bluetooth does not match your selection. Please try again.');
    onDevice(device);
    const cubes = readSavedCubes(storage);
    const known = cubes.find(cube => cube.id === device.id);
    if (known) return known.mac;
    if (!fallback) return null;
    let suggestion = '';
    try { if (!cubes.length) suggestion = normalizeMac(storage.getItem(LEGACY_KEY)) || ''; } catch { /* Continue without a suggestion. */ }
    let invalid = false;
    for (;;) {
      const input = prompt(`${invalid ? 'Invalid MAC address. ' : ''}Enter the Bluetooth MAC address for ${device.name || 'this cube'}:`, suggestion);
      if (input === null || !input.trim()) return null;
      const mac = normalizeMac(input);
      if (mac) return mac;
      suggestion = input.trim();
      invalid = true;
    }
  };
}
