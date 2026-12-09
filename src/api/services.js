/**
 * NVIP platform services. One function per backend endpoint (architecture doc §9),
 * grouped by domain. Pages import from here — never call `http` directly — so
 * swapping a mock for the real endpoint is a one-line change in this file.
 * Everything else goes through src/lib/api.js.
 */
import { http, call } from './client';
import { AGENTS, TIERS } from '../config/agents';

/**
 * The public marketplace reads config/agents.js, not the backend: NVIP-Backend has no anonymous catalog endpoint
 * (`GET /api/v1/agents` is Super Admin only and returns catalog rows, not these cards). What a signed-in tenant may
 * use comes from `GET /api/v1/agents/catalog` (lib/api.js `getAgentCatalog`), read by the pages that need it.
 */
export const marketplaceApi = {
  listAgents: async () => AGENTS,
  getAgent: async (slug) => AGENTS.find((a) => a.slug === slug) ?? null,
  getTiers: async (type) => TIERS[type] ?? [],
};

export const accessApi = {
  /** kind: 'demo' | 'quote' — no account required (FR-PORTAL-03). */
  submitRequest: (kind, payload) =>
    call(() => http.post('/access-requests', { kind, ...payload }), { id: `req_${Date.now()}`, kind, status: 'received' }),
};
