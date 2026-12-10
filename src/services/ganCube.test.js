import test from 'node:test';
import assert from 'node:assert/strict';
import { connectGan } from './ganCube.js';

test('Bluetooth adapter preserves GAN events, commands and cleanup with the maintained API', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth: {} } });
  const commands = [], diagnostics = [], observed = [];
  let observer, unsubscribed = 0, disconnected = 0, deviceRequested = false;
  const connection = {
    deviceName: 'Test cube', deviceMAC: 'AA:BB:CC:DD:EE:FF',
    events$: { subscribe(value) { observer = value; return { unsubscribe() { unsubscribed++; } }; } },
    async sendCubeCommand(command) { commands.push(command.type); },
    disconnect() { disconnected++; },
  };
  try {
    const adapter = await connectGan(event => observed.push(event), {
      expectedDeviceId: 'test-device',
      onDiagnostic: (type, details) => diagnostics.push({ type, ...details }),
      loadModule: async () => ({ connectGanCube: async provider => { deviceRequested = true; await provider({ id: 'test-device', name: 'Test cube' }, false); return connection; } }),
    });
    assert.equal(deviceRequested, true);
    assert.deepEqual(commands, ['REQUEST_FACELETS', 'REQUEST_BATTERY']);
    assert.equal(adapter.deviceName, 'Test cube');
    observer.next({ type: 'MOVE', serial: 1, move: 'R' });
    observer.next({ type: 'MOVE', serial: 2, move: "R'" });
    assert.deepEqual(observed.map(event => event.move), ['R', "R'"]);
    await adapter.send('REQUEST_RESET');
    assert.equal(commands.at(-1), 'REQUEST_RESET');
    adapter.close('user'); adapter.close('user');
    assert.equal(unsubscribed, 1);
    assert.equal(disconnected, 1);
    assert.ok(diagnostics.some(entry => entry.type === 'transport_close' && entry.reason === 'user'));
    assert.ok(!JSON.stringify(diagnostics).includes(connection.deviceMAC));
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  }
});

test('Bluetooth adapter closes its subscription if initial command fails', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth: {} } });
  let unsubscribed = 0, disconnected = 0;
  const connection = {
    events$: { subscribe() { return { unsubscribe() { unsubscribed++; } }; } },
    async sendCubeCommand() { throw new Error('test failure'); },
    disconnect() { disconnected++; },
  };
  try {
    await assert.rejects(connectGan(() => {}, { loadModule: async () => ({ connectGanCube: async () => connection }) }), /test failure/);
    assert.equal(unsubscribed, 1);
    assert.equal(disconnected, 1);
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  }
});

test('diagnostics distinguish a library disconnect request from an app close', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth: {} } });
  const diagnostics = [];
  const connection = {
    events$: { subscribe() { return { unsubscribe() {} }; } },
    async sendCubeCommand() {}, disconnect() {},
  };
  try {
    const adapter = await connectGan(() => {}, { onDiagnostic: type => diagnostics.push(type), loadModule: async () => ({ connectGanCube: async () => connection }) });
    connection.disconnect();
    assert.equal(diagnostics.filter(type => type === 'library_disconnect_requested').length, 1);
    adapter.close('user');
    assert.equal(diagnostics.filter(type => type === 'library_disconnect_requested').length, 1);
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  }
});
