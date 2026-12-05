import { createClient } from '@libsql/client/web';
import { tursoBinding } from '../../lib/turso-binding.mjs';
import worker from '../../worker.mjs';

export const config = { path: '/api/*' };

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
let database;

export function netlifyHandler(binding) {
  const env = {
    Gogo: binding,
    GOGO_DATABASE_ENGINE: 'turso',
    ASSETS: { fetch: () => Response.json({ error: 'Not found' }, { status: 404 }) }
  };
  return request => worker.fetch(request, env);
}

export default async function handler(request) {
  try {
    if (!database && url && authToken) database = tursoBinding(createClient({ url, authToken }));
    return await netlifyHandler(database)(request);
  } catch {
    return Response.json({ error: 'Service temporarily unavailable' }, { status: 503 });
  }
}
