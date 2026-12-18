import { summarizeSolves } from './statistics.js';
import { calculateSolveMetrics } from './solveMetrics.js';
import { prepareUsageStages } from './algorithmUsage.js';

// Derived data only: deleting this database never deletes solve history.
const VERSION = 3;

export function createStatisticsCache({ indexedDB = globalThis.indexedDB, crypto = globalThis.crypto, name = 'cube_statistics_cache_v1', computeStatistics = summarizeSolves, computeFluency = solve => calculateSolveMetrics(solve).fluency, computeUsage = prepareUsageStages } = {}) {
  const memory = new Map();
  const pending = new Map();
  let opening;
  async function digest(value) {
    const json = JSON.stringify(value);
    if (!crypto?.subtle) return null;
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
    return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  }
  function open() {
    if (!opening) opening = new Promise((resolve, reject) => {
      if (!indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('entries');
      request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); opening = null; }; resolve(db); };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Cache database blocked'));
    }).catch(() => null);
    return opening;
  }
  async function read(key) {
    if (memory.has(key)) return memory.get(key);
    try {
      const db = await open();
      if (!db) return null;
      const record = await new Promise((resolve, reject) => {
        const request = db.transaction('entries', 'readonly').objectStore('entries').get(key);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error);
      });
      if (record) memory.set(key, record);
      return record;
    } catch { return null; }
  }
  async function write(key, record) {
    memory.set(key, record);
    try {
      const db = await open();
      if (!db) return;
      await new Promise((resolve, reject) => {
        const tx = db.transaction('entries', 'readwrite');
        tx.objectStore('entries').put(record, key);
        tx.oncomplete = resolve;
        tx.onabort = tx.onerror = () => reject(tx.error);
      });
    } catch { /* Statistics remain available in memory if storage is unavailable. */ }
  }
  async function cached(key, input, calculate) {
    let signature;
    try { signature = await digest([VERSION, input]); } catch { signature = null; }
    if (!signature) return calculate();
    const record = await read(key);
    if (record?.signature === signature) return record.value;
    const taskKey = `${key}:${signature}`;
    if (pending.has(taskKey)) return pending.get(taskKey);
    const task = (async () => {
      const value = await calculate();
      await write(key, { signature, value });
      return value;
    })();
    pending.set(taskKey, task);
    try { return await task; } finally { pending.delete(taskKey); }
  }
  function fluency(solve) {
    return cached(`fluency:${String(solve.id)}`, solve, () => computeFluency(solve));
  }
  return {
    async readDerived(key, input) {
      try {
        const signature = await digest([VERSION, input]);
        if (!signature) return { hit: false };
        const record = await read(`derived:${key}`);
        return record?.signature === signature ? { hit: true, value: record.value } : { hit: false };
      } catch { return { hit: false }; }
    },
    async writeDerived(key, input, value) {
      try {
        const signature = await digest([VERSION, input]);
        if (signature) await write(`derived:${key}`, { signature, value });
      } catch { /* Continue without persistent caching. */ }
    },
    usageStages(solve) {
      return cached(`usage-timing-v2:${String(solve.id)}`, { dnf: solve.dnf, manual: solve.manual, scramble: solve.scramble, moves: solve.moves, timingApproximate: solve.timingApproximate, ms: solve.ms, time: solve.time }, () => computeUsage(solve));
    },
    statistics(solves) {
      return cached('dashboard', solves, async () => {
        const stats = computeStatistics(solves);
        const valid = solves.filter(solve => !solve.dnf);
        const values = [];
        for (let offset = 0; offset < valid.length; offset += 25) {
          values.push(...(await Promise.all(valid.slice(offset, offset + 25).map(fluency))).filter(Number.isFinite));
        }
        const averageFluency = values.length ? `${(values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1)}%` : '—';
        return { stats, averageFluency };
      });
    },
  };
}

export const statisticsCache = createStatisticsCache();
