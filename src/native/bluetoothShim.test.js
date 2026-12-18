import test from 'node:test';
import assert from 'node:assert/strict';
import { installBluetoothLowEnergyShim } from './bluetoothShim.js';
import { serializeBluetooth } from './serializeBluetooth.js';

test('native chooser accepts manufacturer filters and connects the selected cube', async () => {
  const oldDocument = globalThis.document;
  class Element {
    constructor() { this.style = {}; this.children = []; this.handlers = {}; this.textContent = ''; }
    setAttribute() {}
    append(...children) { this.children.push(...children); }
    addEventListener(type, handler) { this.handlers[type] = handler; }
    remove() { this.removed = true; }
  }
  const body = new Element(); globalThis.document = { body, createElement: () => new Element() };
  const listeners = {}, calls = [];
  const plugin = {
    async initialize() {}, async addListener(name, fn) { listeners[name] = fn; return {}; },
    async isAvailable() { return { available: true }; }, async isEnabled() { return { enabled: true }; },
    async requestPermissions() { return { bluetooth: 'granted', location: 'prompt' }; },
    async stopScan() {}, async startScan() {}, async connect(options) { calls.push(options.deviceId); },
    async discoverServices() {}, async getServices() { return { services: [{ uuid: '0000180a-0000-1000-8000-00805f9b34fb', characteristics: [{ uuid: '00002a29-0000-1000-8000-00805f9b34fb', properties: {}, descriptors: [] }] }] }; },
    async readCharacteristic() { return { value: [1, 200] }; }, async disconnect() {},
    async readRssi({ deviceId }) { assert.equal(deviceId, 'aa:bb:cc:dd:ee:02'); return { rssi: -62 }; },
  };
  const root = { navigator: { userAgent: 'Android 14' } };
  try {
    installBluetoothLowEnergyShim(plugin, { root, isNativePlatform: true, isPluginAvailable: true });
    const pending = root.navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'GAN' }, { manufacturerData: [{ companyIdentifier: 0x1234 }] }] });
    await new Promise(resolve => setTimeout(resolve, 5));
    listeners.deviceScanned({ device: { deviceId: 'aa:bb:cc:dd:ee:01', name: 'GAN first', manufacturerData: '0000' } });
    listeners.deviceScanned({ device: { deviceId: 'aa:bb:cc:dd:ee:02', name: 'Other', manufacturerData: '341200' } });
    const panel = body.children[0].children[0], list = panel.children[2];
    assert.equal(list.children.length, 2);
    list.children[1].handlers.click();
    const device = await pending;
    assert.equal(device.id, 'aa:bb:cc:dd:ee:02');
    let advertisement;
    device.addEventListener('advertisementreceived', event => { advertisement = event.manufacturerData; });
    await device.watchAdvertisements();
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(advertisement.get(0x1234).getUint8(0), 0);
    const server = await device.gatt.connect();
    assert.equal(await server.readRssi(), -62);
    const service = await server.getPrimaryService('180a');
    const characteristic = await service.getCharacteristic('2a29');
    assert.deepEqual([...new Uint8Array((await characteristic.readValue()).buffer)], [1, 200]);
    let delivery, disconnected;
    characteristic.addEventListener('characteristicvaluechanged', event => { delivery = event; });
    device.addEventListener('gattserverdisconnected', event => { disconnected = event; });
    const change = { deviceId: device.id, service: service.uuid, characteristic: characteristic.uuid, value: [4, 8], receivedMs: 1200000 };
    listeners.characteristicChanged(change);
    assert.ok(Number.isFinite(characteristic.nativeReceiptTime));
    assert.equal(delivery.target.value.getUint8(1), 8);
    listeners.deviceDisconnected({ deviceId: device.id, status: 8, source: 'bluetooth' });
    assert.equal(await server.readRssi(), null);
    assert.equal(disconnected.status, 8);
    root.navigator.bluetooth.setPreferredDevice(device.id, true);
    assert.equal(await root.navigator.bluetooth.requestDevice(), device);
    await device.gatt.connect();
    root.navigator.bluetooth.abortCachedReconnect();
    assert.equal(device.gatt.connected, false);
    assert.equal(disconnected.source, 'local');
    root.navigator.bluetooth.setPreferredDevice('other', true);
    await assert.rejects(root.navigator.bluetooth.requestDevice(), /Reconnect/);
    assert.equal(body.children.length, 1);
    assert.deepEqual(calls, ['aa:bb:cc:dd:ee:02', 'aa:bb:cc:dd:ee:02']);
    assert.equal(body.children[0].removed, true);
  } finally { globalThis.document = oldDocument; }
});

test('native Bluetooth serializes characteristic operations', async () => {
  let active = 0, maximum = 0;
  const plugin = { async writeCharacteristic() { maximum = Math.max(maximum, ++active); await new Promise(resolve => setTimeout(resolve, 5)); active--; }, async disconnect() {} };
  const wrapped = serializeBluetooth(plugin);
  await Promise.all([wrapped.writeCharacteristic({ deviceId: 'cube' }), wrapped.writeCharacteristic({ deviceId: 'cube' })]);
  assert.equal(maximum, 1);
});

test('RSSI skips a busy queue and a stuck measurement cannot disconnect a cube or block later writes', async () => {
  let samples = 0, writes = 0, disconnects = 0;
  const ble = serializeBluetooth({
    async writeCharacteristic() { writes++; },
    readRssi() { samples++; return new Promise(() => {}); },
    async disconnect() { disconnects++; },
  }, { timeoutMs: 8 });
  const device = { deviceId: 'live' };
  const first = ble.writeCharacteristic(device);
  assert.equal(await ble.readRssi(device), null);
  await first;
  assert.equal(samples, 0);
  await assert.rejects(ble.readRssi(device), /timed out/);
  await ble.writeCharacteristic(device);
  assert.equal(samples, 1);
  assert.equal(writes, 2);
  assert.equal(disconnects, 0);
});

test('a saved preferred cube is selected automatically without selecting a different cube', async () => {
  const oldDocument = globalThis.document;
  class Element {
    constructor() { this.style = {}; this.children = []; this.handlers = {}; }
    setAttribute() {}
    append(...children) { this.children.push(...children); }
    addEventListener(type, handler) { this.handlers[type] = handler; }
    remove() { this.removed = true; }
  }
  const body = new Element(); globalThis.document = { body, createElement: () => new Element() };
  const listeners = {};
  const plugin = {
    async initialize() {}, async addListener(name, fn) { listeners[name] = fn; return {}; },
    async isAvailable() { return { available: true }; }, async isEnabled() { return { enabled: true }; },
    async requestPermissions() { return { bluetooth: 'granted', location: 'prompt' }; },
    async stopScan() {}, async startScan() {},
  };
  const root = { navigator: { userAgent: 'Android 14' } };
  try {
    installBluetoothLowEnergyShim(plugin, { root, isNativePlatform: true, isPluginAvailable: true });
    root.navigator.bluetooth.setPreferredDevice('aa:bb:cc:dd:ee:02');
    const pending = root.navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'GAN' }] });
    await new Promise(resolve => setTimeout(resolve, 5));
    listeners.deviceScanned({ device: { deviceId: 'aa:bb:cc:dd:ee:01', name: 'GAN other' } });
    assert.equal(body.children[0].removed, undefined);
    listeners.deviceScanned({ device: { deviceId: 'aa:bb:cc:dd:ee:02', name: 'GAN saved' } });
    assert.equal((await pending).name, 'GAN saved');
    assert.equal(body.children[0].removed, true);
  } finally { globalThis.document = oldDocument; }
});

test('a stuck GATT operation rejects subsequent operations and disconnects', async () => {
  let disconnected = false, writes = 0;
  const plugin = { writeCharacteristic() { writes++; return new Promise(() => {}); }, async disconnect() { disconnected = true; } };
  const wrapped = serializeBluetooth(plugin, { timeoutMs: 5 });
  const first = wrapped.writeCharacteristic({ deviceId: 'cube' });
  const second = wrapped.writeCharacteristic({ deviceId: 'cube' });
  const results = await Promise.allSettled([first, second]);
  assert.deepEqual(results.map(result => result.status), ['rejected', 'rejected']);
  assert.equal(writes, 1);
  assert.equal(disconnected, true);
});

test('a late command callback cannot tear down a working notification stream or overlap another write', async () => {
  let release, notify, calls = 0, closed = false;
  const ble = serializeBluetooth({
    addListener(name, fn) { notify = fn; },
    writeCharacteristic() {
      calls++;
      if (calls > 1) return Promise.resolve();
      notify({ deviceId: 'live' });
      return new Promise(resolve => { release = resolve; });
    },
    disconnect() { closed = true; },
  }, { timeoutMs: 8 });
  ble.addListener('characteristicChanged', () => {});
  await assert.rejects(ble.writeCharacteristic({ deviceId: 'live' }), /timed out/);
  assert.equal(closed, false);
  await assert.rejects(ble.writeCharacteristic({ deviceId: 'live' }), /not completed/);
  release();
  await ble.writeCharacteristic({ deviceId: 'live' });
  assert.equal(calls, 2);
});
