import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { createAccountSolveStorage } from './accountSolveStorage.js';
import { cancelOutgoingTransfer, listOutgoingTransfers, registerTransferDevice, sendDeviceTransfer, receiveDeviceTransfers } from './deviceTransfers.js';

function cloud() {
  const tables = Object.fromEntries(['cube_transfer_devices', 'cube_transfers', 'cube_transfer_recipients', 'cube_transfer_parts'].map(name => [name, []]));
  const legacy = [{ solve_id: 'old', solve: { id: 'old', time: 12 }, sync_revision: '0' }];
  let failParts = false, failAck = false;
  class Query {
    constructor(name) { this.name = name; this.filters = []; this.action = 'select'; }
    select() { return this; } eq(key, value) { this.filters.push(row => row[key] === value); return this; }
    is(key, value) { this.filters.push(row => (row[key] ?? null) === value); return this; }
    order(key, options) { this.sortKey = key; this.ascending = options?.ascending !== false; return this; }
    range(start, end) { this.start = start; this.end = end; return this; }
    maybeSingle() { this.single = true; return this; }
    insert(value) { this.action = 'insert'; this.value = Array.isArray(value) ? value : [value]; return this; }
    upsert(value) { this.action = 'upsert'; this.value = Array.isArray(value) ? value : [value]; return this; }
    update(value) { this.action = 'update'; this.value = value; return this; }
    delete() { this.action = 'delete'; return this; }
    then(resolve, reject) { return Promise.resolve().then(() => {
      const rows = tables[this.name];
      if (!rows) throw new Error(`Unknown table ${this.name}`);
      if (this.action === 'insert') {
        if (this.name === 'cube_transfer_parts' && failParts) throw new Error('offline');
        rows.push(...structuredClone(this.value).map(row => this.name === 'cube_transfers' ? { status: 'preparing', ...row } : row)); return { error: null };
      }
      if (this.action === 'upsert') {
        for (const value of this.value) { const i = rows.findIndex(row => row.user_id === value.user_id && row.device_id === value.device_id); if (i < 0) rows.push(structuredClone(value)); else rows[i] = structuredClone(value); }
        return { error: null };
      }
      const matches = rows.filter(row => this.filters.every(filter => filter(row)));
      if (this.action === 'update') { for (const row of matches) Object.assign(row, this.value); return { data: structuredClone(this.single ? matches[0] || null : matches), error: null }; }
      if (this.action === 'delete') {
        for (const row of matches) rows.splice(rows.indexOf(row), 1);
        if (this.name === 'cube_transfers') for (const row of matches) for (const table of ['cube_transfer_parts', 'cube_transfer_recipients']) tables[table] = tables[table].filter(part => part.transfer_id !== row.id);
        return { data: structuredClone(this.single ? matches[0] || null : matches), error: null };
      }
      if (this.sortKey) matches.sort((a, b) => (a[this.sortKey] < b[this.sortKey] ? -1 : a[this.sortKey] > b[this.sortKey] ? 1 : 0) * (this.ascending ? 1 : -1));
      const data = matches.slice(this.start || 0, this.end == null ? undefined : this.end + 1);
      return { data: structuredClone(this.single ? data[0] || null : data), error: null };
    }).then(resolve, reject); }
  }
  const client = { from: name => new Query(name), async rpc(name, args) {
    if (name === 'cube_sync_revision') return { data: '0', error: null };
    if (name === 'cube_sync_changes') return { data: [], error: null };
    if (name === 'cube_transfer_legacy_page') return { data: structuredClone(legacy.filter(row => row.solve_id > args.p_after).slice(0, args.p_limit)), error: null };
    if (name === 'cube_acknowledge_transfer') {
      if (failAck) { failAck = false; return { error: new Error('offline') }; }
      const recipient = tables.cube_transfer_recipients.find(row => row.transfer_id === args.p_transfer && row.device_id === args.p_device);
      if (!recipient) return { data: false, error: null };
      recipient.acknowledged_at = 'now';
      if (tables.cube_transfer_recipients.some(row => row.transfer_id === args.p_transfer && !row.acknowledged_at)) return { data: false, error: null };
      const manifest = tables.cube_transfer_parts.filter(row => row.transfer_id === args.p_transfer).flatMap(row => row.payload.legacy);
      for (const item of manifest) { const i = legacy.findIndex(row => row.solve_id === item.id && row.sync_revision === item.revision); if (i >= 0) legacy.splice(i, 1); }
      tables.cube_transfers = tables.cube_transfers.filter(row => row.id !== args.p_transfer);
      tables.cube_transfer_parts = tables.cube_transfer_parts.filter(row => row.transfer_id !== args.p_transfer);
      tables.cube_transfer_recipients = tables.cube_transfer_recipients.filter(row => row.transfer_id !== args.p_transfer);
      return { data: true, error: null };
    }
    throw new Error(`Unknown RPC ${name}`);
  } };
  return { client, tables, legacy, failParts(value) { failParts = value; }, failNextAck() { failAck = true; } };
}

async function account() {
  const store = createAccountSolveStorage('user', { indexedDB: new IDBFactory() });
  await store.initialize([], []);
  return store;
}

test('all selected devices receive results before queue and old cloud copies are deleted', async () => {
  const remote = cloud(), sender = await account(), first = await account(), second = await account();
  for (const device of ['sender', 'phone', 'pc']) await registerTransferDevice(remote.client, 'user', device);
  await sender.mutate(solves => ({ solves: [{ id: 'new', time: 11 }, ...solves] }));
  await sendDeviceTransfer(sender, remote.client, 'user', 'sender', ['phone', 'pc']);
  assert.equal(remote.legacy.length, 1);
  assert.equal((await receiveDeviceTransfers(first, remote.client, 'user', 'phone')).received, 1);
  assert.equal(remote.legacy.length, 1);
  assert.equal(remote.tables.cube_transfers.length, 1);
  assert.deepEqual(new Set((await first.existing()).map(solve => solve.id)), new Set(['old', 'new']));
  assert.equal((await receiveDeviceTransfers(second, remote.client, 'user', 'pc')).received, 1);
  assert.equal(remote.legacy.length, 0);
  assert.equal(remote.tables.cube_transfers.length, 0);
  assert.deepEqual(new Set((await second.existing()).map(solve => solve.id)), new Set(['old', 'new']));
});

test('failed acknowledgment keeps the transfer and retry does not duplicate results', async () => {
  const remote = cloud(), sender = await account(), receiver = await account();
  for (const device of ['sender', 'phone']) await registerTransferDevice(remote.client, 'user', device);
  await sendDeviceTransfer(sender, remote.client, 'user', 'sender', ['phone']);
  remote.failNextAck();
  await assert.rejects(receiveDeviceTransfers(receiver, remote.client, 'user', 'phone'), /offline/);
  assert.equal((await receiver.existing()).length, 1);
  assert.equal(remote.tables.cube_transfers.length, 1);
  assert.equal((await receiveDeviceTransfers(receiver, remote.client, 'user', 'phone')).received, 1);
  assert.equal((await receiver.existing()).length, 1);
  assert.equal(remote.tables.cube_transfers.length, 0);
});

test('failed upload leaves original cloud and local data intact', async () => {
  const remote = cloud(), sender = await account();
  for (const device of ['sender', 'phone']) await registerTransferDevice(remote.client, 'user', device);
  await sender.mutate(solves => ({ solves: [{ id: 'new', time: 11 }, ...solves] }));
  remote.failParts(true);
  await assert.rejects(sendDeviceTransfer(sender, remote.client, 'user', 'sender', ['phone']), /offline/);
  assert.equal(remote.legacy.length, 1);
  assert.equal(remote.tables.cube_transfers.length, 0);
  assert.equal((await sender.existing()).length, 2);
  assert.equal((await sender.pending()).length, 1);
});

test('a missing cloud result in the payload is never acknowledged or removed', async () => {
  const remote = cloud(), sender = await account(), receiver = await account();
  for (const device of ['sender', 'phone']) await registerTransferDevice(remote.client, 'user', device);
  await sendDeviceTransfer(sender, remote.client, 'user', 'sender', ['phone']);
  remote.tables.cube_transfer_parts[0].payload.solves = [];
  await assert.rejects(receiveDeviceTransfers(receiver, remote.client, 'user', 'phone'), /cover/);
  assert.equal(remote.legacy.length, 1);
  assert.equal(remote.tables.cube_transfers.length, 1);
  assert.deepEqual(await receiver.existing(), []);
});

test('a receiver that goes inactive keeps its local copy and retries acknowledgment', async () => {
  const remote = cloud(), sender = await account(), receiver = await account();
  for (const device of ['sender', 'phone']) await registerTransferDevice(remote.client, 'user', device);
  await sendDeviceTransfer(sender, remote.client, 'user', 'sender', ['phone']);
  let checks = 0;
  await receiveDeviceTransfers(receiver, remote.client, 'user', 'phone', () => ++checks < 3);
  assert.equal((await receiver.existing()).length, 1);
  assert.equal(remote.tables.cube_transfers.length, 1);
  await receiveDeviceTransfers(receiver, remote.client, 'user', 'phone');
  assert.equal((await receiver.existing()).length, 1);
  assert.equal(remote.tables.cube_transfers.length, 0);
});

test('a later transfer propagates a deletion without resurrecting it from the old cloud copy', async () => {
  const remote = cloud(), sender = await account(), receiver = await account();
  for (const device of ['sender', 'phone']) await registerTransferDevice(remote.client, 'user', device);
  await sender.mergeLegacyForTransfer([{ id: 'old', time: 12 }]);
  await sender.reconcileLegacyDeletions([], '0', null);
  await sender.mutate(() => ({ solves: [] }));
  await receiver.mergeLegacyForTransfer([{ id: 'old', time: 12 }]);
  await sendDeviceTransfer(sender, remote.client, 'user', 'sender', ['phone']);
  await receiveDeviceTransfers(receiver, remote.client, 'user', 'phone');
  assert.deepEqual(await sender.existing(), []);
  assert.deepEqual(await receiver.existing(), []);
  assert.equal(remote.legacy.length, 0);
});

test('a pending transfer can be cancelled without deleting legacy or local history', async () => {
  const remote = cloud(), sender = await account();
  for (const device of ['sender', 'phone']) await registerTransferDevice(remote.client, 'user', device);
  const sent = await sendDeviceTransfer(sender, remote.client, 'user', 'sender', ['phone']);
  assert.equal((await listOutgoingTransfers(remote.client, 'user', 'sender'))[0].waiting, 1);
  assert.equal(await cancelOutgoingTransfer(remote.client, 'user', 'sender', sent.id), true);
  assert.equal(await cancelOutgoingTransfer(remote.client, 'user', 'sender', sent.id), false);
  assert.deepEqual(await listOutgoingTransfers(remote.client, 'user', 'sender'), []);
  assert.equal(remote.legacy.length, 1);
  assert.equal((await sender.existing()).length, 1);
});

test('edits can travel in both directions without an older transfer undoing the newer edit', async () => {
  const remote = cloud(), first = await account(), second = await account();
  for (const device of ['first', 'second']) await registerTransferDevice(remote.client, 'user', device);
  await first.mutate(solves => ({ solves: [{ id: 'one', time: 12 }, ...solves] }));
  await sendDeviceTransfer(first, remote.client, 'user', 'first', ['second']);
  await receiveDeviceTransfers(second, remote.client, 'user', 'second');
  await second.mutate(solves => ({ solves: solves.map(solve => solve.id === 'one' ? { ...solve, plus2: true } : solve) }));
  await sendDeviceTransfer(second, remote.client, 'user', 'second', ['first']);
  await receiveDeviceTransfers(first, remote.client, 'user', 'first');
  assert.equal((await first.existing()).find(solve => solve.id === 'one').plus2, true);
  await first.receiveTransfer('older-transfer', [{ id: 'one', time: 12 }], []);
  assert.equal((await first.existing()).find(solve => solve.id === 'one').plus2, true);
});

test('a large history is split into parts and all results arrive before cleanup', async () => {
  const remote = cloud(), sender = await account(), receiver = await account();
  for (const device of ['sender', 'phone']) await registerTransferDevice(remote.client, 'user', device);
  await sender.mutate(() => ({ solves: Array.from({ length: 1201 }, (_, id) => ({ id: `result-${id}`, time: 12 })) }));
  await sendDeviceTransfer(sender, remote.client, 'user', 'sender', ['phone']);
  assert.ok(remote.tables.cube_transfer_parts.length > 10);
  await receiveDeviceTransfers(receiver, remote.client, 'user', 'phone');
  assert.equal((await receiver.existing()).length, 1202);
  assert.equal(remote.tables.cube_transfer_parts.length, 0);
});
