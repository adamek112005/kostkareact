import test from 'node:test';
import assert from 'node:assert/strict';
import { createMacProvider, forgetCube, normalizeMac, readSavedCubes, saveCube } from './cubeRegistry.js';

function storage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

test('stores different addresses separately even for cubes with the same name', async () => {
  const store = storage();
  const first = { id: 'one', name: 'Smart cube' }, second = { id: 'two', name: 'Smart cube' };
  assert.equal(saveCube(first, 'aa-bb-cc-dd-ee-01', store), true);
  assert.equal(saveCube(second, 'AA:BB:CC:DD:EE:02', store), true);
  const provider = createMacProvider({ storage: store });
  assert.equal(await provider(first, false), 'AA:BB:CC:DD:EE:01');
  assert.equal(await provider(second, false), 'AA:BB:CC:DD:EE:02');
  forgetCube(first.id, store);
  assert.deepEqual(readSavedCubes(store).map(cube => cube.id), ['two']);
});

test('a different cube cannot accidentally use the selected cube address', async () => {
  const store = storage();
  saveCube({ id: 'one', name: 'Cube 1' }, 'AA:BB:CC:DD:EE:01', store);
  const provider = createMacProvider({ storage: store, expectedDeviceId: 'one' });
  await assert.rejects(() => provider({ id: 'two', name: 'Cube 2' }, false), /does not match/);
});

test('legacy address is only suggested for manual confirmation, never assigned to an unknown cube automatically', async () => {
  const store = storage({ gan_cube_mac: 'AA:BB:CC:DD:EE:01' });
  const calls = [];
  const provider = createMacProvider({ storage: store, prompt: (...args) => { calls.push(args); return 'aa:bb:cc:dd:ee:02'; } });
  const device = { id: 'new', name: 'Cube 2' };
  assert.equal(await provider(device, false), null);
  assert.equal(await provider(device, true), 'AA:BB:CC:DD:EE:02');
  assert.equal(calls[0][1], 'AA:BB:CC:DD:EE:01');
  assert.deepEqual(readSavedCubes(store), []);
});

test('invalid addresses are rejected and storage errors do not prevent connection attempts', async () => {
  assert.equal(normalizeMac('invalid'), null);
  const store = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.deepEqual(readSavedCubes(store), []);
  assert.equal(saveCube({ id: 'one' }, 'AA:BB:CC:DD:EE:01', store), false);
  const responses = ['wrong', 'AA:BB:CC:DD:EE:01'];
  const provider = createMacProvider({ storage: store, prompt: () => responses.shift() });
  assert.equal(await provider({ id: 'one' }, true), 'AA:BB:CC:DD:EE:01');
});
