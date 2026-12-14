/** Sign-in, sessions, two-factor and step-up. Re-exported by lib/api (index.js): import from '@/lib/api'. */
import { api, authApi, withoutRole } from './client';

// ── Auth ──
export const authLogin = (data) => authApi.post('/api/auth/login', data);
export const authRegister = (data) => authApi.post('/api/auth/register', withoutRole(data));
// The logged-in user: role, tenant, team, permissions, creatable_roles, must_change_password.
export const getMe = () => authApi.get('/api/auth/me');
export const changePassword = (currentPassword, newPassword) =>
  authApi.post('/api/auth/change-password', { current_password: currentPassword, new_password: newPassword });
// Super Admin two-factor sign-in, setup and step-up (app/features/auth/mfa.py).
export const authLoginMfa = (mfaToken, { code, recoveryCode } = {}) => authApi.post('/api/auth/login/mfa',
  recoveryCode ? { mfa_token: mfaToken, recovery_code: recoveryCode } : { mfa_token: mfaToken, code });
// Sent with the token being signed out explicitly: the stored copy is removed at the same moment.
export const authLogout = (token) => authApi.post('/api/auth/logout', null,
  { headers: { Authorization: `Bearer ${token}` }, _explicitToken: true });
// Email-code sign-up / sign-in: the Supabase access token is exchanged for an NVIP session (see lib/supabase.js).
// register: { full_name, company_name, timezone } creates the workspace and its first admin (idempotent).
export const supabaseRegister = (supabaseToken, body) => authApi.post('/api/auth/supabase/register', body,
  { headers: { Authorization: `Bearer ${supabaseToken}` }, _explicitToken: true });
export const supabaseSession = (supabaseToken) => authApi.post('/api/auth/supabase/session', null,
  { headers: { Authorization: `Bearer ${supabaseToken}` }, _explicitToken: true });
// The server's code and message from a { detail: { code, message } } refusal (or a plain detail string).
export const errorDetail = (error) => {
  const detail = error?.response?.data?.detail;
  if (detail && typeof detail === 'object') return { code: detail.code || null, message: detail.message || null };
  return { code: null, message: typeof detail === 'string' ? detail : null };
};
export const getMfaStatus = () => authApi.get('/api/auth/mfa');
export const startMfaEnrollment = () => authApi.post('/api/auth/mfa/enroll');
export const verifyMfaEnrollment = (code) => authApi.post('/api/auth/mfa/enroll/verify', { code });
export const regenerateRecoveryCodes = () => authApi.post('/api/auth/mfa/recovery-codes');
export const verifyStepUp = (code) => authApi.post('/api/auth/step-up', { code });
export const listOwnSessions = () => api.get('/api/admin/security/sessions');
export const listUserSessions = (userId) => api.get(`/api/admin/users/${userId}/sessions`);
export const revokeSession = (sessionId, reason) => api.post(`/api/admin/security/sessions/${sessionId}/revoke`,
  reason ? { reason } : {});
export const resetUserMfa = (userId, reason) => api.post(`/api/admin/users/${userId}/mfa/reset`, { reason });
