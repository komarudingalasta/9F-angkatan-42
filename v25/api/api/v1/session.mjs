import { database } from '../../lib/db.mjs';
import { sessionRoute } from '../../lib/session.mjs';

export default sessionRoute(database);
