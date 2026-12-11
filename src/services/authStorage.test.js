import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { createAuthStorage } from './authStorage.js';

test('stores, reads and removes the account session without localStorage', async () => {
  const storage = createAuthStorage(new IDBFactory());
  assert.equal(await storage.getItem('session'), null);
  await storage.setItem('session', 'token');
  assert.equal(await storage.getItem('session'), 'token');
  await storage.removeItem('session');
  assert.equal(await storage.getItem('session'), null);
});

test('reports unavailable account storage instead of silently dropping a session', async () => {
  const storage = createAuthStorage(null);
  await assert.rejects(storage.setItem('session', 'token'), /IndexedDB unavailable/);
});
