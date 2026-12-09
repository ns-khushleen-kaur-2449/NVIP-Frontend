/**
 * The NVIP API client, one module per domain. Import from '@/lib/api' (this file), never from a domain file:
 * tests mock '@/lib/api' as a whole.
 */
export * from './auth';
export * from './admin';
export * from './agents';
export * from './hiring';
export * from './realEstate';
export * from './prospects';
export * from './reports';
export * from './voice';
export * from './operations';
export * from './billing';
export { authApi, reportApi, voiceApi, http, API_BASE } from './client';
export { voiceApi as default } from './client';
