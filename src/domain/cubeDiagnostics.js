// A bounded, memory-only log. Only explicitly selected fields are retained.
export function createCubeDiagnostics({ limit = 1000, now = () => Date.now() } = {}) {
  let entries = [];
  let discarded = 0;
  return {
    record(type, details = {}) {
      const entry = { time: new Date(now()).toISOString(), type };
      for (const [key, value] of Object.entries(details)) {
        if (value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) entry[key] = value;
        else if (typeof value === 'string') entry[key] = value.replace(/\b(?:[\da-f]{2}[:-]){5}[\da-f]{2}\b/gi, '[redacted]').slice(0, 120);
      }
      entries.push(entry);
      if (entries.length > limit) { entries.shift(); discarded++; }
    },
    snapshot() { return { format: 'cube-diagnostics', version: 1, discarded, entries: entries.map(entry => ({ ...entry })) }; },
    clear() { entries = []; discarded = 0; },
  };
}
