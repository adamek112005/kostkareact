import { readCloudChanges, readCloudRevision } from './cloudSolves.js';

const PAGE_SIZE = 500;
const PART_SIZE = 50;
const WRITE_BATCH = 10;
const revisionPattern = /^(0|[1-9]\d*)$/;

function check(error) { if (error) throw error; }
function transferId() {
  if (!globalThis.crypto?.randomUUID) throw new Error('Secure transfer IDs are unavailable in this browser.');
  return globalThis.crypto.randomUUID();
}
function deviceName(id) {
  const agent = globalThis.navigator?.userAgent || '';
  const kind = /Android/i.test(agent) ? 'Android' : /iPhone|iPad/i.test(agent) ? 'iPhone / iPad' : 'Computer';
  return `${kind} · ${id.slice(-4)}`;
}

function validateCoverage(solves, deleted, manifest) {
  const represented = new Set();
  for (const entry of [...solves, ...deleted]) {
    const raw = entry && typeof entry === 'object' ? entry.id : entry;
    if ((typeof raw !== 'string' && typeof raw !== 'number') || String(raw).trim() === '') throw new Error('Transfer contains a result without an ID.');
    const id = String(raw);
    if (represented.has(id)) throw new Error('Transfer contains duplicate result IDs.');
    represented.add(id);
  }
  for (const entry of manifest) {
    if (!entry || typeof entry.id !== 'string' || typeof entry.revision !== 'string' || !revisionPattern.test(entry.revision) || !represented.has(entry.id)) throw new Error('Transfer does not cover all cloud results.');
  }
}

export async function registerTransferDevice(client, userId, deviceId) {
  const { error } = await client.from('cube_transfer_devices').upsert({ user_id: userId, device_id: deviceId, name: deviceName(deviceId), last_seen: new Date().toISOString() }, { onConflict: 'user_id,device_id' });
  check(error);
}

export async function listTransferDevices(client, userId, deviceId) {
  const { data, error } = await client.from('cube_transfer_devices').select('device_id, name, last_seen').eq('user_id', userId).order('last_seen', { ascending: false });
  check(error);
  if (!Array.isArray(data)) throw new Error('Invalid device list.');
  return data.filter(device => typeof device.device_id === 'string' && device.device_id !== deviceId);
}

export async function listOutgoingTransfers(client, userId, deviceId) {
  const { data: headers, error } = await client.from('cube_transfers').select('id, created_at, status').eq('user_id', userId).eq('sender_device', deviceId).order('created_at', { ascending: false });
  check(error);
  if (!Array.isArray(headers)) throw new Error('Invalid outgoing transfer list.');
  const results = [];
  for (const header of headers) {
    const response = await client.from('cube_transfer_recipients').select('device_id, acknowledged_at').eq('user_id', userId).eq('transfer_id', header.id);
    check(response.error);
    if (!Array.isArray(response.data)) throw new Error('Invalid recipient list.');
    results.push({ id: header.id, status: header.status, total: response.data.length, waiting: response.data.filter(recipient => !recipient.acknowledged_at).length });
  }
  return results;
}

export async function cancelOutgoingTransfer(client, userId, deviceId, id) {
  const { data, error } = await client.from('cube_transfers').delete().eq('user_id', userId).eq('sender_device', deviceId).eq('id', id).select('id').maybeSingle();
  check(error);
  return Boolean(data);
}

async function readLegacyForTransfer(client, active) {
  const watermark = await readCloudRevision(client);
  if (watermark === null) throw new Error('The transfer database setup is not installed.');
  const solves = [], manifest = [], revisions = Object.create(null);
  let after = '';
  while (active()) {
    const { data, error } = await client.rpc('cube_transfer_legacy_page', { p_after: after, p_limit: PAGE_SIZE });
    check(error);
    if (!Array.isArray(data) || data.length > PAGE_SIZE) throw new Error('Invalid legacy history page.');
    for (const row of data) {
      if (!row?.solve || typeof row.solve !== 'object' || Array.isArray(row.solve) || String(row.solve.id) !== row.solve_id || typeof row.sync_revision !== 'string' || !revisionPattern.test(row.sync_revision)) throw new Error('Invalid legacy result.');
      solves.push(row.solve);
      revisions[row.solve_id] = row.sync_revision;
      if (BigInt(row.sync_revision) <= BigInt(watermark)) manifest.push({ id: row.solve_id, revision: row.sync_revision });
    }
    if (data.length < PAGE_SIZE) return { solves, manifest, revisions };
    const next = data.at(-1)?.solve_id;
    if (!next || next === after) throw new Error('Invalid legacy pagination.');
    after = next;
  }
  throw new Error('Account changed while preparing the transfer.');
}

async function reconcileLegacyChanges(store, client, active) {
  let cursor = await store.syncCursor();
  if (cursor === null) {
    const initialized = await store.reconcileLegacyDeletions([], '0', null);
    cursor = initialized === null ? await store.syncCursor() : '0';
  }
  while (active()) {
    const page = await readCloudChanges(client, cursor);
    if (!active()) throw new Error('Account changed while preparing the transfer.');
    if (!page.solves.length) return;
    const merged = await store.reconcileLegacyDeletions(page.solves, page.cursor, cursor);
    if (merged === null) { cursor = await store.syncCursor(); continue; }
    cursor = page.cursor;
    if (!page.hasMore) return;
  }
  throw new Error('Account changed while preparing the transfer.');
}

export async function sendDeviceTransfer(store, client, userId, deviceId, recipientIds, active = () => true) {
  const recipients = [...new Set(recipientIds)].filter(id => typeof id === 'string' && id && id !== deviceId);
  if (!recipients.length) throw new Error('Select at least one other device.');
  const available = await listTransferDevices(client, userId, deviceId);
  if (recipients.some(id => !available.some(device => device.device_id === id))) throw new Error('A selected device is no longer available.');
  await reconcileLegacyChanges(store, client, active);
  const legacy = await readLegacyForTransfer(client, active);
  if (!active()) throw new Error('Account changed while preparing the transfer.');
  await reconcileLegacyChanges(store, client, active);
  await store.mergeLegacyForTransfer(legacy.solves, legacy.revisions);
  const snapshot = await store.transferSnapshot();
  validateCoverage(snapshot.solves, snapshot.deleted, legacy.manifest);
  if (!active()) throw new Error('Account changed while preparing the transfer.');
  const id = transferId();
  const count = Math.max(1, Math.ceil(snapshot.solves.length / PART_SIZE), Math.ceil(snapshot.deleted.length / PART_SIZE), Math.ceil(legacy.manifest.length / PART_SIZE));
  let created = false;
  try {
    let response = await client.from('cube_transfers').insert({ user_id: userId, id, sender_device: deviceId, part_count: count });
    check(response.error); created = true;
    response = await client.from('cube_transfer_recipients').insert(recipients.map(recipient => ({ user_id: userId, transfer_id: id, device_id: recipient })));
    check(response.error);
    for (let start = 0; start < count; start += WRITE_BATCH) {
      if (!active()) throw new Error('Account changed while sending the transfer.');
      const parts = [];
      for (let index = start; index < Math.min(count, start + WRITE_BATCH); index++) {
        const from = index * PART_SIZE, to = from + PART_SIZE;
        parts.push({ user_id: userId, transfer_id: id, part_index: index, payload: { solves: snapshot.solves.slice(from, to), deleted: snapshot.deleted.slice(from, to), legacy: legacy.manifest.slice(from, to) } });
      }
      response = await client.from('cube_transfer_parts').insert(parts);
      check(response.error);
    }
    if (!active()) throw new Error('Account changed while sending the transfer.');
    response = await client.from('cube_transfers').update({ status: 'ready' }).eq('user_id', userId).eq('id', id).eq('status', 'preparing').select('id').maybeSingle();
    check(response.error);
    if (response.data?.id !== id) throw new Error('The transfer could not be finalized.');
    await store.acknowledgeMany(snapshot.operations);
    return { id, recipients: recipients.length, count: snapshot.solves.length };
  } catch (error) {
    if (created) {
      // Never delete a ready transfer: it might already be in use by a recipient.
      try { await client.from('cube_transfers').delete().eq('user_id', userId).eq('id', id).eq('status', 'preparing'); } catch { /* Retry cleanup when online. */ }
    }
    throw error;
  }
}

async function readParts(client, userId, id, expected) {
  if (!Number.isSafeInteger(expected) || expected < 1 || expected > 100000) throw new Error('Invalid transfer size.');
  const parts = [];
  for (let offset = 0; offset < expected; offset += PAGE_SIZE) {
    const { data, error } = await client.from('cube_transfer_parts').select('part_index, payload').eq('user_id', userId).eq('transfer_id', id).order('part_index').range(offset, offset + PAGE_SIZE - 1);
    check(error);
    if (!Array.isArray(data) || !data.length) throw new Error('Transfer is incomplete.');
    for (const row of data) {
      if (row.part_index !== parts.length || !row.payload || !Array.isArray(row.payload.solves) || !Array.isArray(row.payload.deleted) || !Array.isArray(row.payload.legacy)) throw new Error('Invalid transfer part.');
      parts.push(row.payload);
    }
  }
  if (parts.length !== expected) throw new Error('Transfer is incomplete.');
  return parts;
}

export async function receiveDeviceTransfers(store, client, userId, deviceId, active = () => true) {
  const { data: inbox, error } = await client.from('cube_transfer_recipients').select('transfer_id').eq('user_id', userId).eq('device_id', deviceId).is('acknowledged_at', null);
  check(error);
  if (!Array.isArray(inbox)) throw new Error('Invalid transfer inbox.');
  let received = 0, conflicts = 0, solves = null;
  for (const item of inbox) {
    if (!active()) break;
    const { data: header, error: headerError } = await client.from('cube_transfers').select('id, status, part_count').eq('user_id', userId).eq('id', item.transfer_id).eq('status', 'ready').maybeSingle();
    check(headerError);
    if (!header) continue;
    const parts = await readParts(client, userId, header.id, header.part_count);
    if (!active()) break;
    const incoming = parts.flatMap(part => part.solves), deleted = parts.flatMap(part => part.deleted);
    validateCoverage(incoming, deleted, parts.flatMap(part => part.legacy));
    const saved = await store.receiveTransfer(header.id, incoming, deleted);
    solves = saved.solves;
    conflicts += saved.conflicts;
    if (!active()) break;
    const ack = await client.rpc('cube_acknowledge_transfer', { p_transfer: header.id, p_device: deviceId });
    check(ack.error);
    received++;
  }
  return { solves, received, conflicts };
}
