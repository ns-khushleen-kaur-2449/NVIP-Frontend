# NVIP — Netsmartz Voice Intelligence Platform (frontend)

One portal for every NVIP voice agent: AI Receptionist / Router, Outbound Lead Gen,
Inbound Voice SDR, Hiring and Real Estate. All agents run on the same platform
(Twilio · Vapi · Nylas); each one is a configuration, not a separate app.

It is a React 19 single-page app that talks to one backend, the NVIP API (FastAPI).

## Quick start

You need Node.js 22 (the version Netlify builds with) and the backend running on
`http://localhost:8000`. See the backend README for that.

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
npm start                 # http://localhost:3000
```

Sign in at `/login` with a user from the backend's seed data.

## Configuration

Settings are read at build time from `.env`. Only `REACT_APP_*` variables reach the browser, so never
put secrets in them.

| Variable | Purpose |
|---|---|
| `REACT_APP_BACKEND_URL` | The API origin. Leave empty locally (falls back to `http://localhost:8000`); set per deployment in Netlify. Never commit an ngrok URL. |
| `REACT_APP_SUPABASE_URL`, `REACT_APP_SUPABASE_ANON_KEY` | Optional: email-code sign-up and sign-in (`/register`, `/login/code`). Both empty hides them. |
| `REACT_APP_NVIP_API_URL`, `REACT_APP_NVIP_USE_MOCKS` | The public "Request a quote" form (`src/api/`). With mocks on (the default) the form answers locally. |
| `BACKEND_URL` | Optional target of the dev-server proxy in `vite.config.mjs` (default `http://localhost:8000`). |

`REACT_APP_VOICE_AGENT_URL` and `REACT_APP_REPORT_AGENT_URL` are deprecated: everything is served by the
one backend, and `src/lib/api` uses `REACT_APP_BACKEND_URL` first.

## Scripts

| Command | What it does |
|---|---|
| `npm start` | Dev server on port 3000 with hot reload. |
| `npm test` | Runs every test once (Jest). Add `--watch` while developing. |
| `npm run build` | Production build in `build/`. |
| `npm run preview` | Serves the production build locally on port 3000. |

The app is built and served by Vite (`vite.config.mjs`), which sets the `@` → `src/` import alias, the dev-server
proxy and the `REACT_APP_*` variables (they keep their names, so `.env` files and Netlify settings are unchanged).
Tests run on Jest (`jest.config.js`, `babel.config.js`).

## Project structure

```
src/
├── App.jsx            the route table and the app-wide providers
├── index.js           entry point
├── pages/             one file per screen; tests sit next to them as *.test.jsx
│   ├── public/        marketplace, agent detail, pricing, how it works, demo/quote, email-code sign-in
│   ├── auth/          login, register, sign-up callback, invite, MFA setup, change password, 403
│   ├── admin/         the Super Admin platform area (/admin/*)
│   ├── agentWorkspace/, agentConfig/, campaignBuilder/   an agent's workspace, configuration and campaign builder
│   ├── hiring/, realEstate/                             the Hiring and Real Estate agents
│   ├── prospects/     leads, prospecting, research, Google Sheets sync, conversion
│   ├── operations/    appointments, callbacks, do-not-call, intent review
│   ├── reports/       dashboards, reports, call quality, audio upload, agent runs, weights
│   └── account/       billing, book a demo, settings
├── components/        feature components (voice, leads, hiring, ops, admin, ...) and ui/ (shadcn primitives)
├── layouts/           PublicLayout (the public site)
├── context/           ThemeContext (light/dark)
├── lib/               api/ (the API client, one module per domain), AuthContext, rbac.js, shared helpers
├── api/               the public quote form's client (src/api/client.js, services.js)
├── config/            agents.js: the agent catalog shown on the public site
├── hooks/             shared hooks (polling, call logs, API actions)
└── test/              test helpers and fixtures (renderWithAuth, lead score fixtures)
```

Import the API client from `@/lib/api` (never from a file inside `lib/api/`): tests mock `@/lib/api` as a whole.

UI building blocks are shadcn/ui components (Radix UI + Tailwind CSS) in `components/ui/`, configured in
`components.json`. Toasts use `sonner`. Charts use Recharts.

## Main screens

| Area | Routes |
|---|---|
| Public site | `/`, `/marketplace/:slug`, `/pricing`, `/how-it-works`, `/request-demo`, `/request-quote` |
| Sign-in | `/login`, `/login/code`, `/register`, `/auth/callback`, `/invite/:token` |
| Agents | `/agents`, `/agents/:agentType` (configuration), `/agents/:agentSlug/*` (workspace), `/hiring_agent/*`, `/real_estate_agent/*` |
| Leads and prospecting | `/prospects`, `/leads`, `/prospecting`, `/research`, `/sheets-sync`, `/conversion` |
| Calling | `/voice_agent`, `/voice-campaigns`, `/call-logs`, `/single-call`, `/audio-upload`, `/call-quality`, `/agent-runs` |
| Operations | `/operations`, `/appointments`, `/callbacks`, `/do-not-call`, `/inbox`, `/meetings` |
| Dashboards and reports | `/dashboard`, `/reports`, `/reports/legacy`, `/strategist`, `/weight-config` |
| Catalog | `/catalog`, `/knowledge-base`, `/projects`, `/properties`, `/marketplace/listings` |
| Account | `/settings`, `/settings/users`, `/settings/calendar`, `/billing`, `/book-demo` |
| Platform (Super Admin) | `/admin/overview`, `/admin/tenants`, `/admin/users`, `/admin/tenant-users`, `/admin/agent-catalog`, `/admin/tools`, `/admin/operations`, `/admin/usage`, `/admin/controls`, `/admin/audit-logs`, `/admin/security`, `/admin/integrations` |

What each role can see is defined in `src/lib/rbac.js` (it mirrors the backend's
`app/core/permissions.py`). The frontend only hides things; the backend enforces every rule.

## Analytics

PostHog is loaded in `public/index.html`. Session recordings mask all text and element attributes, and
pages that cannot be masked safely (sign-in, registration, settings, billing, inbox, calls, audio upload,
call quality) are never recorded. Keep that list in step when adding a page that shows personal data.

## Deployment

Netlify builds the site with `netlify.toml` (Node 22, `vite build`, `build/` published, all routes
served by `index.html`). Set `REACT_APP_BACKEND_URL` in Netlify's environment variables for each
deploy context.
