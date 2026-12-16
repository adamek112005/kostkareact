// Cloud access is deliberately separate from local storage, so a failed network
// request cannot delete or overwrite the user's existing on-device history.
const PAGE_SIZE = 500;
const WRITE_BATCH = 200;

export async function readCloudSolves(client, userId) {
  if (!userId) throw new Error('Sign in before reading cloud results.');
  const rows = [];
  let after = null;
  for (;;) {
    let query = client.from('cube_solves').select('solve_id, solve').eq('user_id', userId).order('solve_id');
    if (after !== null) query = query.gt('solve_id', after);
    const { data, error } = await query.range(0, PAGE_SIZE - 1);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('Invalid cloud response.');
    for (const row of data) {
      if (!row?.solve || typeof row.solve !== 'object' || Array.isArray(row.solve) || String(row.solve.id) !== row.solve_id) {
        throw new Error('Cloud history contains an invalid result.');
      }
      rows.push(row.solve);
    }
    if (data.length < PAGE_SIZE) return rows;
    const next = data.at(-1)?.solve_id;
    if (typeof next !== 'string' || next === after) throw new Error('Invalid cloud pagination.');
    after = next;
  }
}

const validCursor = value => typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value);
const missingSyncFunctions = error => error?.code === 'PGRST202' || error?.code === '42883';

// null means the database still has the legacy schema; all other errors are real failures.
export async function readCloudRevision(client) {
  const { data, error } = await client.rpc('cube_sync_revision');
  if (error) { if (missingSyncFunctions(error)) return null; throw error; }
  if (!validCursor(data)) throw new Error('Invalid cloud synchronization revision.');
  return data;
}

export async function readCloudSnapshot(client, userId) {
  // Capture the committed watermark before reading the baseline. Changes that
  // race with pagination will be read again after this revision.
  const cursor = await readCloudRevision(client);
  const solves = await readCloudSolves(client, userId);
  return { solves, cursor };
}

export async function readCloudChanges(client, cursor) {
  if (!validCursor(cursor)) throw new Error('Invalid synchronization cursor.');
  const { data, error } = await client.rpc('cube_sync_changes', { p_after: cursor, p_limit: PAGE_SIZE });
  if (error) throw error;
  if (!Array.isArray(data) || data.length > PAGE_SIZE) throw new Error('Invalid cloud changes.');
  let last = BigInt(cursor);
  const solves = data.map(row => {
    if (!row?.solve || typeof row.solve !== 'object' || Array.isArray(row.solve) || String(row.solve.id) !== row.solve_id || !validCursor(row.sync_revision)) throw new Error('Invalid cloud change.');
    const revision = BigInt(row.sync_revision);
    if (revision <= last) throw new Error('Cloud changes are out of order.');
    last = revision;
    return row.solve;
  });
  return { solves, cursor: last.toString(), hasMore: data.length === PAGE_SIZE };
}

export async function uploadCloudSolves(client, userId, solves) {
  if (!userId) throw new Error('Sign in before saving cloud results.');
  for (let offset = 0; offset < solves.length; offset += WRITE_BATCH) {
    const rows = solves.slice(offset, offset + WRITE_BATCH).map(solve => {
      if (!solve || (typeof solve.id !== 'string' && typeof solve.id !== 'number') || String(solve.id).trim() === '') throw new Error('Cannot upload a result without an ID.');
      return { user_id: userId, solve_id: String(solve.id), solve };
    });
    const { error } = await client.from('cube_solves').upsert(rows, { onConflict: 'user_id,solve_id' });
    if (error) throw error;
  }
}

export async function deleteCloudSolve(client, userId, id) {
  if (!userId) throw new Error('Sign in before deleting cloud results.');
  const { error } = await client.from('cube_solves').delete().eq('user_id', userId).eq('solve_id', String(id));
  if (error) throw error;
}
