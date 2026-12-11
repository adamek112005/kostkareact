// Cloud access is deliberately separate from local storage, so a failed network
// request cannot delete or overwrite the user's existing on-device history.
const PAGE_SIZE = 500;
const WRITE_BATCH = 200;

export async function readCloudSolves(client, userId) {
  if (!userId) throw new Error('Sign in before reading cloud results.');
  const rows = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await client.from('cube_solves')
      .select('solve_id, solve').eq('user_id', userId).order('solve_id')
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('Invalid cloud response.');
    for (const row of data) {
      if (!row?.solve || typeof row.solve !== 'object' || Array.isArray(row.solve) || String(row.solve.id) !== row.solve_id) {
        throw new Error('Cloud history contains an invalid result.');
      }
      rows.push(row.solve);
    }
    if (data.length < PAGE_SIZE) return rows;
  }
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
