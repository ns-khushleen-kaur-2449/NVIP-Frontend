import path from 'node:path';
import { defineConfig, loadEnv, transformWithOxc } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

// Source files keep their .js names and contain JSX (Create React App allowed that; Vite parses .js as plain
// JavaScript), so .js files under src are compiled as JSX before the React plugin sees them.
const jsxInJs = () => ({
  name: 'jsx-in-js',
  enforce: 'pre',
  async transform(code, id) {
    if (!/\/src\/.*\.js$/.test(id.split('?')[0].replace(/\\/g, '/'))) return null;
    return transformWithOxc(code, id, { lang: 'jsx', jsx: { runtime: 'automatic' } });
  },
});

// The backend paths the dev server forwards (the old src/setupProxy.js list). Not '/auth': the backend serves auth
// under /api/auth, and /auth/callback is a frontend page (the sign-up confirmation link lands there).
const PROXIED = ['/api', '/vapi-webhook', '/voice-agent', '/audio', '/call-analysis', '/weights', '/executive-selection', '/config'];

// Every process.env.* the source reads. They keep their REACT_APP_ names, so .env files and the Netlify
// environment variables work unchanged. One that is not set becomes undefined, as it was under Create React App.
const ENV_NAMES = [
  'REACT_APP_BACKEND_URL',
  'REACT_APP_NVIP_API_URL',
  'REACT_APP_NVIP_USE_MOCKS',
  'REACT_APP_REPORT_AGENT_URL',
  'REACT_APP_VOICE_AGENT_URL',
  'REACT_APP_SUPABASE_URL',
  'REACT_APP_SUPABASE_ANON_KEY',
  'REACT_APP_SUPABASE_PUBLISHABLE_KEY',
];

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['REACT_APP_', 'BACKEND_URL']);
  const define = Object.fromEntries(
    ENV_NAMES.map((name) => [`process.env.${name}`, name in env ? JSON.stringify(env[name]) : 'undefined']),
  );
  const target = env.BACKEND_URL || 'http://localhost:8000';

  return {
    plugins: [jsxInJs(), react()],
    define,
    resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
    // The dependency scan reads src/*.js too, so it must also accept JSX there.
    optimizeDeps: { rolldownOptions: { moduleTypes: { '.js': 'jsx' } } },
    server: {
      port: 3000,
      host: true, // like Create React App: reachable as localhost and as 127.0.0.1
      // A proxy key is a prefix match, so '/audio' also caught the frontend page /audio-upload; the keys are anchored
      // to a whole path segment (the pattern is a regular expression when it starts with ^).
      proxy: Object.fromEntries(PROXIED.map((p) => [`^${p}(/|\\?|$)`, { target, changeOrigin: true }])),
    },
    preview: { port: 3000 },
    build: { outDir: 'build', emptyOutDir: true },
  };
});
