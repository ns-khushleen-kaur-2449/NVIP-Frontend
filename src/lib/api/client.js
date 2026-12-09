import axios from 'axios';
import { STEP_UP_REQUIRED, requestStepUp } from '@/lib/stepUp';

/**
 * All domains are served by the unified backend at REACT_APP_BACKEND_URL.
 */
const normalizeBase = (value) => (value || '').replace(/\/+$/, '');

/**
 * ONE base URL. Identity, CRM, Voice, Report and marketplace are all served by
 * the single backend (app.main:app) on one origin.
 *
 * REACT_APP_VOICE_AGENT_URL and REACT_APP_REPORT_AGENT_URL are deprecated.
 * They are still read so existing deployments keep booting, but they pointed at
 * the same monolith already. Set REACT_APP_BACKEND_URL only.
 */
const API_BASE = normalizeBase(
  process.env.REACT_APP_BACKEND_URL ||
  process.env.REACT_APP_VOICE_AGENT_URL ||
  process.env.REACT_APP_REPORT_AGENT_URL ||
  'http://localhost:8000'
);

/**
 * ONE Axios client. Every request path below is absolute from the origin, so
 * Voice/CRM/auth paths carry their own `/api` prefix and Report paths
 * (`/audio`, `/call-analysis`, `/weights`) carry none — exactly the URLs the
 * backend has always served.
 */
const http = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json', 'ngrok-skip-browser-warning': 'true' },
});

// Existing export names are preserved. They are all the same client now.
const authApi = http;
const voiceApi = http;
const api = http;
const reportApi = http;

const isValidToken = (token) => Boolean(token) && token !== 'undefined' && token !== 'null';

const _addAuthInterceptor = (instance) => {
  instance.interceptors.request.use((config) => {
    // A token given for this one request (logout, the Supabase sign-in exchange) is sent as given.
    if (config._explicitToken) return config;
    const token = localStorage.getItem('estateops_token');
    // Only login is anonymous; creating a user (/auth/register) needs the creator's token.
    const isLogin = config.url?.includes('/auth/login');
    if (!isLogin && isValidToken(token)) {
      config.headers.Authorization = `Bearer ${token}`;
    } else if (config.headers.Authorization && (isLogin || !config._explicitToken)) {
      delete config.headers.Authorization;
    }
    return config;
  });
  instance.interceptors.response.use(
    (response) => response,
    async (error) => {
      // FastAPI answers an unknown route with exactly {"detail": "Not Found"}; the backend's own 404s always name
      // what is missing ("Prospect not found"). So this one is an endpoint the backend has not built yet: show a
      // plain message instead of the raw "Not Found". The status stays 404, so callers can still check it.
      const data = error.response?.data;
      if (error.response?.status === 404 && data?.detail === 'Not Found') {
        error.response.data = { ...data, detail: 'This feature is not available yet.' };
      }
      const action = error.response?.headers?.['x-auth-required-action'];
      // A high-risk action without a fresh step-up: ask for a code, then send the same request once more.
      if (error.response?.status === 403 && action === STEP_UP_REQUIRED && error.config && !error.config._steppedUp) {
        if (await requestStepUp()) return instance({ ...error.config, _steppedUp: true });
        return Promise.reject(error);
      }
      // A 403 the user must act on (temporary password, suspended organisation, MFA setup): AuthContext shows the screen.
      if (error.response?.status === 403 && action) {
        window.dispatchEvent(new CustomEvent('auth:required-action', { detail: action }));
      }
      if (error.response?.status === 401) {
        if (!window.location.pathname.includes('/login') && !error.config.url?.includes('/auth/')) {
          localStorage.removeItem('estateops_token');
          localStorage.removeItem('estateops_user');
          window.location.href = '/login';
        }
      }
      return Promise.reject(error);
    }
  );
};

_addAuthInterceptor(http);

// The role is never sent: the backend decides it (two roles only; see lib/rbac.js).
const withoutRole = ({ role: _role, ...data }) => data;

export { authApi, voiceApi, api, reportApi, http, API_BASE, withoutRole };
