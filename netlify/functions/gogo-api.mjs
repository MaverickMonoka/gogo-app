import { createClient } from '@libsql/client/web';
import { tursoBinding } from '../../lib/turso-binding.mjs';
import worker from '../../worker.mjs';
import { catalogueResponse, catalogueSchemaReady, estimateResponse } from '../../lib/staging-catalogue.mjs';

const customerReads = new Set(['/api/health', '/api/catalogue', '/api/products', '/api/restaurants']);
const noStore = { 'Cache-Control': 'no-store' };
const respond = (body, status = 200) => Response.json(body, { status, headers: noStore });

export const config = { path: '/api/*' };

export function netlifyHandler(binding, { testRides = false } = {}) {
  const env = {
    Gogo: binding,
    GOGO_DATABASE_ENGINE: 'turso',
    ASSETS: { fetch: () => Response.json({ error: 'Not found' }, { status: 404 }) }
  };
  return async request => {
    const { pathname, searchParams } = new URL(request.url);
    const testRide = testRides && request.method === 'POST' && pathname === '/api/rides';
    if (pathname === '/api/estimate' && request.method === 'POST') return estimateResponse(binding, request);
    const paymentRoute = pathname === '/api/create-order' || pathname.startsWith('/api/payments/');
    if (paymentRoute || (request.method !== 'GET' && !testRide)) {
      return Response.json(
        { error: 'This is a preview. Live submissions and payments are disabled.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (pathname === '/api/restaurants' && searchParams.get('mode') === 'admin') {
      return respond({ error: 'Private dashboards are disabled in this preview.' }, 403);
    }
    if (request.method === 'GET' && !customerReads.has(pathname)) {
      const privateRoute = ['/api/operations', '/api/ride-dispatch'].includes(pathname);
      return respond({ error: privateRoute ? 'Private dashboards are disabled in this preview.' : 'Not found' }, privateRoute ? 403 : 404);
    }
    if (pathname === '/api/catalogue' || pathname === '/api/products') return catalogueResponse(binding);
    if (pathname === '/api/health') {
      const core = await worker.fetch(request, env);
      const state = await core.json();
      const catalogue = await catalogueSchemaReady(binding);
      const ready = core.ok && catalogue;
      return respond({ ...state, status: ready ? 'ok' : 'degraded',
        orderingConfigured: false, paymentConfigured: false, preview: true,
        diagnostics: { ...state.diagnostics, catalogueSchemaReady: catalogue }
      }, ready ? 200 : 503);
    }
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
