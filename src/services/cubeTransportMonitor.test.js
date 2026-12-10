import test from 'node:test';
import assert from 'node:assert/strict';
import { monitorCubeTransport } from './cubeTransportMonitor.js';

function target() {
  const listeners = new Map();
  return {
    addEventListener(type, listener) { listeners.set(type, listener); },
    removeEventListener(type, listener) { if (listeners.get(type) === listener) listeners.delete(type); },
    emit(type) { listeners.get(type)?.(); },
  };
}

test('shares only identical in-flight history requests and permits retries', async () => {
  const writes = [];
  const resolvers = [];
  const original = function (packet) { writes.push([...packet]); return new Promise(resolve => resolvers.push(resolve)); };
  const connection = { sendCommandMessage: original };
  const monitor = monitorCubeTransport(connection, null, () => {}, () => 100);
  const history = Uint8Array.from([0xd1, 4, 17, 0, 4, 0]);
  const same = connection.sendCommandMessage(history);
  assert.equal(connection.sendCommandMessage(history), same);
  const different = connection.sendCommandMessage(Uint8Array.from([0xd1, 4, 19, 0, 4, 0]));
  const normal = connection.sendCommandMessage(Uint8Array.from([0xdd, 4, 0, 0xed]));
  assert.equal(writes.length, 3);
  assert.equal(monitor.snapshot().historyCoalesced, 1);
  assert.equal(monitor.snapshot().historyInFlight, 2);
  resolvers[0](); resolvers[1](); resolvers[2]();
  await Promise.all([same, different, normal]);
  assert.equal(monitor.snapshot().historyInFlight, 0);
  const retry = connection.sendCommandMessage(history);
  assert.equal(writes.length, 4);
  resolvers[3](); await retry;
  monitor.close();
  assert.equal(connection.sendCommandMessage, original);
});

test('records notification and link timing without packet contents', () => {
  let time = 10;
  const characteristic = target(), device = target(), records = [];
  const monitor = monitorCubeTransport({ stateCharacteristic: characteristic }, device, (type, details) => records.push({ type, ...details }), () => time);
  characteristic.emit('characteristicvaluechanged');
  time = 230;
  device.emit('gattserverdisconnected');
  assert.equal(records[0].type, 'bluetooth_link_disconnected');
  assert.equal(records[0].rawNotifications, 1);
  assert.equal(records[0].sinceRawNotificationMs, 220);
  monitor.close();
  device.emit('gattserverdisconnected');
  assert.equal(records.length, 1);
});

test('history write failures are counted and can be retried', async () => {
  let attempts = 0;
  const connection = { async sendCommandMessage() { attempts++; if (attempts === 1) throw new Error('failed'); } };
  const monitor = monitorCubeTransport(connection, null, () => {});
  const history = Uint8Array.from([0x68, 3, 5, 0, 2, 0]);
  await assert.rejects(connection.sendCommandMessage(history), /failed/);
  assert.equal(monitor.snapshot().historyFailed, 1);
  await connection.sendCommandMessage(history);
  assert.equal(attempts, 2);
  monitor.close();
});
