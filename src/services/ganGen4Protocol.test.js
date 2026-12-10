import test from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { connectGanCube } = require('smartcube-web-bluetooth');

// Test the pinned library with an encrypted, synthetic Gen4 notification.
// The fake MAC and packet data do not belong to a real device.
test('Gen4 receives both turns and cube timestamps from one BLE notification', async () => {
  const mac = '00:11:22:33:44:55';
  const salt = mac.split(':').map(value => parseInt(value, 16)).reverse();
  const rootKey = [1, 2, 66, 40, 49, 145, 22, 7, 32, 5, 24, 84, 66, 17, 18, 83];
  const rootIv = [17, 3, 50, 40, 33, 1, 118, 39, 32, 149, 120, 20, 50, 18, 2, 67];
  const salted = source => Buffer.from(source.map((value, i) => i < 6 ? (value + salt[i]) % 255 : value));
  const encrypt = data => {
    const output = Uint8Array.from(data), key = salted(rootKey), iv = salted(rootIv);
    for (const offset of [0, output.length - 16]) {
      const cipher = createCipheriv('aes-128-cbc', key, iv); cipher.setAutoPadding(false);
      output.set(Buffer.concat([cipher.update(output.slice(offset, offset + 16)), cipher.final()]), offset);
    }
    return output;
  };
  const setBits = (data, offset, length, value) => {
    for (let bit = 0; bit < length; bit++) {
      const index = offset + bit, mask = 1 << (7 - index % 8);
      if ((value >> (length - bit - 1)) & 1) data[index >> 3] |= mask;
      else data[index >> 3] &= ~mask;
    }
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const listeners = new Map(), deviceListeners = new Map();
  const stateCharacteristic = {
    addEventListener(type, handler) { listeners.set(type, handler); },
    removeEventListener(type) { listeners.delete(type); },
    async startNotifications() {}, async stopNotifications() {},
  };
  const device = {
    id: 'fake-device', name: 'GAN-test',
    addEventListener(type, handler) { deviceListeners.set(type, handler); },
    removeEventListener(type) { deviceListeners.delete(type); },
  };
  const service = { uuid: '00000010-0000-fff7-fff6-fff5fff4fff0', device };
  const command = { service, properties: { write: true, writeWithoutResponse: false }, async writeValueWithResponse() {} };
  service.getCharacteristic = async uuid => uuid === '0000fff5-0000-1000-8000-00805f9b34fb' ? command : stateCharacteristic;
  const server = { connected: true, async getPrimaryServices() { return [service]; }, async getPrimaryService() { return service; }, disconnect() { this.connected = false; } };
  device.gatt = { ...server, async connect() { return this; } };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth: { async requestDevice() { return device; } } } });
  let connection;
  try {
    connection = await connectGanCube(async () => mac);
    const events = [];
    const subscription = connection.events$.subscribe(event => events.push(event));
    const emit = async data => {
      const bytes = encrypt(data);
      await listeners.get('characteristicvaluechanged')({ target: { value: new DataView(bytes.buffer) } });
    };
    const snapshot = new Uint8Array(20);
    snapshot[0] = 0xED; snapshot[1] = 18; snapshot[2] = 10;
    for (let i = 0; i < 7; i++) setBits(snapshot, 32 + 3 * i, 3, i);
    for (let i = 0; i < 11; i++) setBits(snapshot, 69 + 4 * i, 4, i);
    await emit(snapshot);
    assert.equal(events.at(-1)?.type, 'FACELETS');
    const packet = new Uint8Array(20), view = new DataView(packet.buffer);
    packet[0] = 1; packet[1] = 7; view.setUint32(2, 1000, true); view.setUint16(6, 11, true); packet[8] = 2;
    packet[9] = 1; packet[10] = 7; view.setUint32(11, 1040, true); view.setUint16(15, 12, true); packet[17] = 32;
    await emit(packet);
    const moves = events.filter(event => event.type === 'MOVE');
    assert.deepEqual(moves.map(move => [move.serial, move.move, move.cubeTimestamp]), [[11, 'U', 1000], [12, 'R', 1040]]);
    subscription.unsubscribe();
  } finally {
    await connection?.disconnect();
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  }
});
