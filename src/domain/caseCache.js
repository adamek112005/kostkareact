import { extractSolveCases } from '../domain/cubeEngine.js';
import { encodeSolve } from '../services/solveCodec.js';

// Increase the database version when classification rules change.
const DATABASE = 'cube_case_analysis_v1';
const STORE = 'cases';
const memoryCache = new Map();
let loading;

export function caseSignature(solve) {
  return JSON.stringify([solve.scramble || '', encodeSolve({ moves: solve.moves || [] }).moves]);
}

const legacySignature = solve => JSON.stringify([solve.scramble || '', solve.moves || []]);

export function compactCaseEntries(cache, solves) {
  const entries = [];
  for (const solve of solves) {
    const id = String(solve.id), entry = cache.get(id);
    if (!entry || entry.signature !== legacySignature(solve)) continue;
    const signature = caseSignature(solve);
    if (signature.length >= entry.signature.length) continue;
    const compact = { ...entry, signature };
    cache.set(id, compact);
    entries.push([id, compact]);
  }
  return entries;
}

export function getCaseCache() { return memoryCache; }

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
    const request = globalThis.indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
}

export function loadCaseCache() {
  if (!loading) loading = openDatabase().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (!memoryCache.has(String(cursor.key))) memoryCache.set(String(cursor.key), cursor.value);
      cursor.continue();
    };
    tx.oncomplete = () => { db.close(); resolve(memoryCache); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  })).catch(() => memoryCache);
  return loading;
}

export function cachedCases(cache, solve) {
  const entry = cache.get(String(solve.id));
  if (!entry || (entry.signature !== caseSignature(solve) && entry.signature !== legacySignature(solve)) || !entry.cases || !Array.isArray(entry.cases.f)) return null;
  return entry.cases;
}

export function analyzeCases(solve) {
  const moves = Array.isArray(solve.moves) ? solve.moves.map(m => typeof m === 'string' ? { m, t: 0 } : m) : String(solve.moves || '').split(/\s+/).filter(Boolean).map(token => { const [m, t] = token.split('@'); return { m, t: Number(t) || 0 }; });
  return extractSolveCases({ ...solve, moves });
}

export async function saveCaseEntries(entries) {
  if (!entries.length) return;
  try {
    const db = await openDatabase();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      for (const [id, value] of entries) store.put(value, id);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  } catch { /* Continue with the in-memory cache if storage is unavailable or full. */ }
}
