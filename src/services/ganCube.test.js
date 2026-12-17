import test from 'node:test';
import assert from 'node:assert/strict';
import { connectGan } from './ganCube.js';

test('periodic battery requests are deferred while a solve is active', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth: {} } });
  const commands = []; let callback, solving = true, cancelled = false;
  const connection = { events$: { subscribe() { return { unsubscribe() {} }; } }, async sendCubeCommand(command) { commands.push(command.type); }, disconnect() {} };
  try {
    const adapter = await connectGan(() => {}, { isSolving: () => solving, scheduleInterval: fn => { callback = fn; return 3; }, cancelInterval: id => { cancelled = id === 3; }, loadModule: async () => ({ connectGanCube: async () => connection }) });
    callback(); await Promise.resolve();
    assert.deepEqual(commands, ['REQUEST_FACELETS', 'REQUEST_BATTERY']);
    solving = false; callback(); await Promise.resolve();
    assert.deepEqual(commands, ['REQUEST_FACELETS', 'REQUEST_BATTERY', 'REQUEST_BATTERY']);
    adapter.close(); assert.equal(cancelled, true);
  } finally { if (original) Object.defineProperty(globalThis, 'navigator', original); else delete globalThis.navigator; }
});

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

test('command failure and disconnect diagnostics include context without device identifiers', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth: {} } });
  const diagnostics = [];
  const device = { id: 'secret-id', name: 'Private cube', gatt: { connected: true } };
  let observer;
  const connection = {
    deviceMAC: 'AA:BB:CC:DD:EE:FF',
    events$: { subscribe(value) { observer = value; return { unsubscribe() {} }; } },
    async sendCubeCommand(command) {
      if (command.type === 'REQUEST_RESET') throw new DOMException('secret-id Private cube AA:BB:CC:DD:EE:FF failure', 'NotSupportedError');
    },
    disconnect() {},
  };
  try {
    const adapter = await connectGan(() => {}, {
      onDiagnostic: (type, details) => diagnostics.push({ type, ...details }),
      loadModule: async () => ({ connectGanCube: async provider => { await provider(device, false); return connection; } }),
    });
    await assert.rejects(adapter.send('REQUEST_RESET', { reason: 'reset' }), { name: 'NotSupportedError' });
    const failure = diagnostics.find(item => item.type === 'command_failed');
    assert.equal(failure.reason, 'reset');
    assert.equal(failure.gattConnected, true);
    assert.equal(failure.activeCommands, 1);
    assert.equal(typeof failure.durationMs, 'number');
    assert.equal(failure.message, '[redacted] [redacted] [redacted] failure');
    device.gatt.connected = false;
    observer.next({ type: 'DISCONNECT' });
    assert.equal(diagnostics.find(item => item.type === 'gatt_disconnect_event').gattConnected, false);
    adapter.close();
    assert.ok(!JSON.stringify(diagnostics).includes(device.id));
    assert.ok(!JSON.stringify(diagnostics).includes(device.name));
    assert.ok(!JSON.stringify(diagnostics).includes(connection.deviceMAC));
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  }
});

test('page exit disconnects GATT immediately even if driver cleanup is delayed', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth: {} } });
  let gattDisconnects = 0;
  const device = { id: 'exit-test', name: 'Test cube', gatt: { connected: true, disconnect() { gattDisconnects++; this.connected = false; } } };
  const connection = {
    events$: { subscribe() { return { unsubscribe() {} }; } },
    async sendCubeCommand() {},
    disconnect() { return new Promise(() => {}); },
  };
  try {
    const adapter = await connectGan(() => {}, { loadModule: async () => ({ connectGanCube: async provider => { await provider(device, false); return connection; } }) });
    adapter.close('pagehide');
    adapter.close('pagehide');
    assert.equal(gattDisconnects, 1);
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  }
});
