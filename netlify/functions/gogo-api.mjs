import { createClient } from '@libsql/client/web';
import { tursoBinding } from '../../lib/turso-binding.mjs';
import worker from '../../worker.mjs';
import { catalogueResponse } from '../../lib/staging-catalogue.mjs';

export const config = { path: '/api/*' };

export function netlifyHandler(binding, { testRides = false } = {}) {
  const env = {
    Gogo: binding,
    GOGO_DATABASE_ENGINE: 'turso',
    ASSETS: { fetch: () => Response.json({ error: 'Not found' }, { status: 404 }) }
  };
  return request => {
    const { pathname } = new URL(request.url);
    const testRide = testRides && request.method === 'POST' && pathname === '/api/rides';
    const paymentRoute = pathname === '/api/create-order' || pathname.startsWith('/api/payments/');
    if (paymentRoute || (request.method !== 'GET' && !testRide)) {
      return Response.json(
        { error: 'This is a preview. Live submissions and payments are disabled.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (pathname === '/api/catalogue') return catalogueResponse(binding);
    return worker.fetch(request, env);
  };
}

export function createNetlifyHandler(settings) {
  const url = settings.TURSO_DATABASE_URL;
  const authToken = settings.TURSO_AUTH_TOKEN;
  const testRides = settings.GOGO_STAGING_TEST_RIDES === 'true';
  let binding;

  return async request => {
    try {
      if (!binding && url && authToken) binding = tursoBinding(createClient({ url, authToken }));
      return await netlifyHandler(binding, { testRides })(request);
    } catch {
      return Response.json({ error: 'Service temporarily unavailable' }, { status: 503 });
    }
  };
}

export default createNetlifyHandler(process.env);
