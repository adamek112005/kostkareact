import test from 'node:test';
import assert from 'node:assert/strict';
import { connectGan } from './ganCube.js';

test('native signal sampling runs between solves and the disconnect log includes battery and RSSI', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth: {} } });
  let samples = 0, solving = false, listener, adapter;
  const intervals = new Map(), diagnostics = [];
  const device = Object.assign(new EventTarget(), {
    gatt: { connected: true, readRssi: async () => { samples++; return -50 - samples; } },
  });
  const connection = {
    device, events$: { subscribe(value) { listener = value; return { unsubscribe() {} }; } },
    async sendCubeCommand() {}, disconnect() {},
  };
  try {
    adapter = await connectGan(() => {}, {
      isSolving: () => solving,
      scheduleInterval(fn, ms) { intervals.set(ms, fn); return ms; },
      cancelInterval: ms => intervals.delete(ms),
      onDiagnostic: (type, details) => diagnostics.push({ type, ...details }),
      loadModule: async () => ({ connectGanCube: async () => connection }),
    });
    // RSSI now runs after the background battery write, independently of connect.
    await Promise.resolve();
    listener.next({ type: 'BATTERY', batteryLevel: 82 });
    assert.equal(samples, 1);
    solving = true;
    intervals.get(15000)();
    assert.equal(samples, 1);
    solving = false;
    intervals.get(15000)();
    await Promise.resolve();
    assert.equal(samples, 2);
    device.gatt.connected = false;
    device.dispatchEvent(Object.assign(new Event('gattserverdisconnected'), { status: 8 }));
    const loss = diagnostics.find(event => event.type === 'gatt_disconnect_event');
    assert.equal(loss.rssiDbm, -52);
    assert.equal(loss.batteryLevel, 82);
    assert.ok(loss.batteryAgeMs >= 0);
    assert.ok(loss.rssiAgeMs >= 0);
    adapter.close();
    assert.equal(intervals.size, 0);
  } finally {
    adapter?.close();
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  }
});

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

test('Gen1 snapshots have no move serial, battery failure is not a disconnect', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth: {} } });
  const observed = [], records = [];
  let listener, adapter;
  try {
    const connection = {
      chrMoves: {}, chrState: {},
      events$: { subscribe(value) { listener = value; return { unsubscribe() {} }; } },
      async sendCubeCommand(command) { if (command.type === 'REQUEST_BATTERY') throw new Error('unavailable'); },
      disconnect() {},
    };
    adapter = await connectGan(event => observed.push(event), {
      onDiagnostic: (type, details) => records.push({ type, ...details }),
      loadModule: async () => ({ connectGanCube: async () => connection }),
    });
    listener.next({ type: 'FACELETS', serial: 0 });
    listener.next({ type: 'MOVE', serial: 79, move: 'F2' });
    assert.deepEqual(observed.map(e => e.serial), [null, 79]);
    assert.ok(records.some(e => e.type === 'protocol' && e.generation === 1));
    assert.equal(adapter.requestHistory, undefined);
  } finally { adapter?.close(); if (original) Object.defineProperty(globalThis, 'navigator', original); else delete globalThis.navigator; }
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

test('a missing startup reply is retried and a native link loss is reported once before driver cleanup', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth: {} } });
  const records = [], observed = [], commands = [];
  const device = Object.assign(new EventTarget(), { id: 'hidden', gatt: { connected: true } });
  let observer, adapter;
  const connection = {
    device, driver: { createCommandMessage: () => [4] },
    events$: { subscribe(value) { observer = value; return { unsubscribe() {} }; } },
    async sendCubeCommand(command) { commands.push(command.type); },
    disconnect() {},
  };
  try {
    adapter = await connectGan(event => observed.push(event), {
      onDiagnostic: (type, details) => records.push({ type, ...details }),
      loadModule: async () => ({ connectGanCube: async () => connection }),
    });
    await new Promise(resolve => setTimeout(resolve, 625));
    assert.deepEqual(commands, ['REQUEST_FACELETS', 'REQUEST_FACELETS']);
    observer.next({ type: 'FACELETS', serial: 1, facelets:'invalid' });
    assert.equal(commands.length,2);
    observer.next({ type: 'FACELETS', serial: 1, facelets:[...'URFDLB'].map(face=>face.repeat(9)).join('') });
    assert.equal(commands.at(-1),'REQUEST_BATTERY');
    device.gatt.connected = false;
    device.dispatchEvent(Object.assign(new Event('gattserverdisconnected'), { status: 8 }));
    assert.equal(observed.at(-1).type, 'DISCONNECT');
    observer.next({ type: 'DISCONNECT' });
    assert.equal(observed.filter(e => e.type === 'DISCONNECT').length, 1);
    assert.equal(records.find(e => e.type === 'gatt_disconnect_event').gattStatus, 8);
  } finally {
    adapter?.close();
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

test('a pending battery write does not delay a validated connection or its first move', async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis,'navigator');
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{bluetooth:{}}});
  t.after(()=>{ if(previous) Object.defineProperty(globalThis,'navigator',previous); else delete globalThis.navigator; });
  let listener, release, syncing=false;
  const events=[];
  const gate = new Promise(resolve=>{release=resolve;});
  const connection={
    driver:{createCommandMessage:()=>[4]},
    events$:{subscribe(observer){listener=observer;return {unsubscribe(){}};}},
    sendCubeCommand({type}){
      if(type==='REQUEST_BATTERY') return gate;
      listener.next({type:'FACELETS',serial:1,facelets:[...'URFDLB'].map(face=>face.repeat(9)).join('')});
    },disconnect(){},
  };
  const adapter=await connectGan(e=>events.push(e.type),{
    onSynchronizing:()=>{syncing=true;},
    loadModule:async()=>({connectGanCube:async()=>connection}),
    scheduleInterval:()=>0,cancelInterval:()=>{},
  });
  try {
    assert.equal(syncing,true);
    listener.next({type:'MOVE',move:'D',serial:2});
    assert.deepEqual(events,['FACELETS','MOVE']);
  } finally {release();adapter.close();}
});
