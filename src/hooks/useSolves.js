import { useCallback, useEffect, useState } from 'react';
import { readSolves, writeSolves } from '../services/solveStorage.js';
import { planBackupImport } from '../domain/backup.js';
function load() {
  try { return { solves: readSolves(), error: null }; }
  catch { return { solves: [], error: 'Could not read the saved solve history.' }; }
}
export function useSolves() {
  const [snapshot, setSnapshot] = useState(load);
  const reload = useCallback(() => setSnapshot(load()), []);
  const append = useCallback(imported => {
    const existing = readSolves();
    const solves = [...existing, ...imported];
    writeSolves(solves);
    setSnapshot({ solves, error: null });
  }, []);
  const importBackup = useCallback((incoming, skipDuplicates) => {
    const existing = readSolves();
    const result = planBackupImport(incoming, existing, skipDuplicates);
    const solves = [...existing, ...result.imported];
    writeSolves(solves);
    setSnapshot({ solves, error: null });
    return result;
  }, []);
  const add = useCallback(solve => {
    const solves = [solve, ...readSolves()];
    writeSolves(solves);
    setSnapshot({ solves, error: null });
  }, []);
  const update = useCallback((id, change) => {
    const solves = readSolves().map(solve => solve.id === id ? { ...solve, ...change } : solve);
    writeSolves(solves);
    setSnapshot({ solves, error: null });
  }, []);
  const remove = useCallback(id => {
    const solves = readSolves().filter(solve => solve.id !== id);
    writeSolves(solves);
    setSnapshot({ solves, error: null });
  }, []);
  useEffect(() => {
    function onStorage(event) { if (event.key === 'gan_solves' || event.key === null) reload(); }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [reload]);
  return { ...snapshot, reload, append, importBackup, add, update, remove };
}
