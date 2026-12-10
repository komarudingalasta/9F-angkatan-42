import { route } from '../lib/http.mjs';

export default route(['GET'], (_req, res) => {
  res.status(200).json({ status: 'ok', version: '25' });
});
