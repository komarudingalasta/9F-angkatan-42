import { authConfig, authSecret } from '../lib/config.mjs';
import { database } from '../lib/db.mjs';
import { HttpError, route } from '../lib/http.mjs';

export function readiness(db, validateAuth) {
  return route(['GET'], async (_req, res) => {
    validateAuth();
    const { rows: [state] } = await db().query(`
      SELECT current_user AS role, current_database() AS db,
        has_table_privilege(current_user, 'pakkom_v25.accounts', 'SELECT') AS can_read,
        has_table_privilege(current_user, 'pakkom_v25.accounts', 'UPDATE') AS can_write,
        to_regprocedure('pakkom_v25.correct_attendance(uuid,date[],text[],jsonb)') IS NOT NULL AS rate_ready
    `);
    if (state.role !== 'pakkom_v25_runtime' || state.db !== 'pakkom_analytics'
        || !state.can_read || state.can_write || !state.rate_ready) {
      throw new HttpError(503, 'Service unavailable');
    }
    res.status(200).json({ status: 'ready' });
  });
}

export default readiness(database, () => { authConfig(); authSecret(); });
