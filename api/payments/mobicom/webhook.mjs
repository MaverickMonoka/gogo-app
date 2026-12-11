import { endpoint } from '../../../lib/vercel-gogo.mjs';
export default { fetch: endpoint('/api/payments/mobicom/webhook') };
