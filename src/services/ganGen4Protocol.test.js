import test from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv } from 'node:crypto';
import { createRequire } from 'node:module';
import { installGanMoveStream } from './ganMoveStream.js';

const require = createRequire(import.meta.url);
const { connectGanCube } = require('smartcube-web-bluetooth');

// Test the pinned library with an encrypted, synthetic Gen4 notification.
// The fake MAC and packet data do not belong to a real device.
async function withDriver(gen, check, resumeSerial = null) {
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
  const service = { uuid: ({ 2: '6e400001-b5a3-f393-e0a9-e50e24dc4179', 3: '8653000a-43e6-47b7-9cb0-5fc21d4ae340', 4: '00000010-0000-fff7-fff6-fff5fff4fff0' })[gen], device };
  const command = { service, properties: { write: true, writeWithoutResponse: false }, async writeValueWithResponse() {} };
  service.getCharacteristic = async uuid => /^(0000fff5|8653000c|28be4a4a)/.test(uuid) ? command : stateCharacteristic;
  const server = { connected: true, async getPrimaryServices() { return [service]; }, async getPrimaryService() { return service; }, disconnect() { this.connected = false; } };
  device.gatt = { ...server, async connect() { return this; } };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth: { async requestDevice() { return device; } } } });
  let connection;
  try {
    connection = await connectGanCube(async () => mac);
    const records = [];
    const stream = installGanMoveStream(connection, (type, details) => records.push({ type, ...details }), resumeSerial);
    assert.equal(stream.generation, gen);
    const events = [];
    const subscription = connection.events$.subscribe(event => events.push(event));
    const emit = async data => {
      const bytes = encrypt(data);
      await listeners.get('characteristicvaluechanged')({ target: { value: new DataView(bytes.buffer) } });
    };
    if (resumeSerial !== null) {
      const first = new Uint8Array(20);
      first.set([1,7,10,0,0,0,10,0,2]);
      await emit(first);
    }
    const snapshot = new Uint8Array(20);
    const offset = ({ 2: 12, 3: 40, 4: 32 })[gen];
    if (gen === 2) { snapshot[0] = 0x40; setBits(snapshot, 4, 8, 10); }
    if (gen === 3) snapshot.set([0x55, 2, 17, 10, 0]);
    if (gen === 4) snapshot.set([0xed, 18, 10, 0]);
    for (let i = 0; i < 7; i++) setBits(snapshot, offset + 3 * i, 3, i);
    for (let i = 0; i < 11; i++) setBits(snapshot, offset + (gen === 2 ? 35 : 37) + 4 * i, 4, i);
    await emit(snapshot);
    assert.equal(events.at(-1)?.type, 'FACELETS');
    await check({ emit, events, stream, records, connection, setBits, device });
    subscription.unsubscribe();
  } finally {
    await connection?.disconnect();
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  }
}

test('Gen1 recovers from short polling errors quickly and backs off on persistent failures', () => {
  const retries = [], records = [];
  const connection = { chrState: {}, chrMoves: {}, schedulePoll: delay => retries.push(delay) };
  installGanMoveStream(connection, type => records.push(type));
  for (const failures of [0, 1, 2, 10]) {
    connection.pollFailures = failures;
    connection.schedulePoll(failures ? 2000 : 30);
  }
  assert.deepEqual(retries, [30, 60, 120, 2000]);
  assert.equal(records.filter(type => type === 'poll_failed').length, 3);
});

test('same-cube Gen4 reconnect preserves turns received before the first position', () => withDriver(4, async ({events,records}) => {
  assert.deepEqual(events.map(e=>e.type),['MOVE','FACELETS']);
  assert.equal(events[0].serial,10);
  assert.equal(events[0].cubeTimestamp,10);
  assert.ok(records.some(e=>e.type==='rejoin_decoder_seeded'));
},9));

test('Gen4 receives both turns and cube timestamps from one BLE notification', () => withDriver(4, async ({ emit, events }) => {
  const packet = new Uint8Array(20), view = new DataView(packet.buffer);
  packet[0] = 1; packet[1] = 7; view.setUint32(2, 1000, true); view.setUint16(6, 11, true); packet[8] = 2;
  packet[9] = 1; packet[10] = 7; view.setUint32(11, 1040, true); view.setUint16(15, 12, true); packet[17] = 32;
  await emit(packet);
  const moves = events.filter(event => event.type === 'MOVE');
  assert.deepEqual(moves.map(move => [move.serial, move.move, move.cubeTimestamp]), [[11, 'U', 1000], [12, 'R', 1040]]);
}));

for (const gen of [3, 4]) test(`Gen${gen}: reordered burst of 32 turns cannot stall the decoder or force disconnect`, () => withDriver(gen, async ({ emit, events, stream, records, connection, device }) => {
  const serials = [...Array.from({ length: 31 }, (_, i) => i + 12), 11];
  for (const serial of serials) {
    const packet = new Uint8Array(20);
    packet.set([1, 7, 100, 0, 0, 0, serial, 0, 2], gen === 3 ? 1 : 0);
    if (gen === 3) packet[0] = 0x55;
    await emit(packet);
  }
  assert.equal(device.gatt.connected, true);
  assert.deepEqual(events.slice(1).map(e => e.serial), serials);
  assert.equal(connection.driver.moveBuffer.length, 0);
  const requests = [];
  connection.sendCommandMessage = async bytes => requests.push([...bytes.slice(2, 6)]);
  await stream.requestHistory(255, 4);
  await stream.requestHistory(0, 1);
  assert.deepEqual(requests, [[255, 0, 2, 0], [1, 0, 2, 0]]);
  const history = new Uint8Array(20);
  history.set(gen === 3 ? [0x55, 6, 2, 11, 0] : [0xd1, 2, 11, 0]);
  await emit(history);
  assert.ok(events.slice(-2).every(e => e.fromHistory && e.localTimestamp === null && e.cubeTimestamp === null));
  await emit(new Uint8Array(20));
  assert.equal(records.at(-1).reason, 'validation');
}));

test('Gen2 recovers older missing turns from a delayed frame without double-counting its clock', () => withDriver(2, async ({ emit, events, setBits }) => {
  for (const serial of [19, 12, 12, 20]) {
    const frame = new Uint8Array(20);
    frame[0] = 0x20;
    setBits(frame, 4, 8, serial);
    for (let i = 0; i < 7; i++) setBits(frame, 47 + 16 * i, 16, 100);
    await emit(frame);
  }
  assert.deepEqual(events.slice(1).map(e => e.serial), [13, 14, 15, 16, 17, 18, 19, 11, 12, 20]);
  assert.equal(events.at(-1).cubeTimestamp, 800);
  assert.equal(events.at(-2).localTimestamp, null);
}));

test('Gen2 retains measured bundled turns and ignores a late duplicate frame', () => withDriver(2, async ({ emit, events, setBits }) => {
  for (const serial of [12, 11, 13]) {
    const frame = new Uint8Array(20);
    frame[0] = 0x20;
    setBits(frame, 4, 8, serial);
    for (let i = 0; i < 7; i++) setBits(frame, 47 + 16 * i, 16, 100);
    await emit(frame);
  }
  assert.deepEqual(events.slice(1).map(e => [e.serial, e.cubeTimestamp]), [[11, 100], [12, 200], [13, 300]]);
}));
