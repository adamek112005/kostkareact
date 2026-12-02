const STORAGE_KEY = 'gan_solves';
export function readSolves() {
  const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  if (!Array.isArray(data)) throw new Error('Nieprawidłowy format zapisanej historii.');
  return data.filter(item => item && typeof item === 'object');
}

export function writeSolves(solves) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(solves));
}
