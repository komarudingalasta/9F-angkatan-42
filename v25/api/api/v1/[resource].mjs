import { database } from '../../lib/db.mjs';
import { resourceRoute } from '../../lib/resources.mjs';
import { HttpError, route } from '../../lib/http.mjs';

const handlers = new Map(['me', 'students', 'classes', 'accounts', 'attendance', 'duty', 'sync',
  'records', 'summaries', 'subjects', 'calendar', 'leave', 'reports', 'awards', 'profiles', 'preferences', 'identity', 'coaching', 'audit']
  .map(resource => [resource, resourceRoute(resource, database)]));
const missing = route(['GET', 'POST', 'PATCH', 'DELETE'], () => {
  throw new HttpError(404, 'Not found');
});

export default (req, res) => {
  const resource = new URL(req.url, 'http://localhost').pathname.split('/').at(-1);
  const query = { ...req.query };
  delete query.resource;
  req.query = query;
  return (handlers.get(resource) || missing)(req, res);
};
