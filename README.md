# SimplyFly Onboarding (frontend)

The airport onboarding app as a standalone frontend. The onboarding pages are the same module that runs inside
SimplyFly's frontend (`Frontend/src/modules/onboarding`), copied here so it can run on its own domain with its own
sign-in. Its backend is PyServices (the onboarding API); sign-in goes to PyServices' own
login by default, or to SimplyFly's Node backend, both with the same contract.

## Run locally

```bash
npm install
cp .env.example .env   # then fill in VITE_API_SECRET_KEY
npm run dev            # http://localhost:5174
```

PyServices (port 8080) must be running with `AUTH_SOURCE=local`. To sign in through Node instead, set `VITE_API_URL` to
Node's address (port 3100) and `AUTH_SOURCE=node` in PyServices. Sign in with an admin or
superadmin account; other accounts are turned away.

Other commands: `npm run build` (type check and production build), `npm run lint`, `npm run preview`.

## Settings (`.env`, see `.env.example`)

| Variable | Meaning |
|---|---|
| `VITE_API_URL` | The login backend, PyServices' `/api/v1/accounts` or Node: `/user/login`, `/user/profile`, `/user/logout`, `/auth/refresh-token` |
| `VITE_PYSERVICES_URL` | The PyServices API, including `/api/v1` |
| `VITE_API_SECRET_KEY` | Must equal the login backend's `API_SECRET_KEY` (encrypted login responses) |
| `VITE_NODE_ENV` | `production` turns `console.*` off |

`.env` is git-ignored; only `.env.example` is committed.

## Layout

| Path | What it is |
|---|---|
| `src/modules/onboarding/` | The onboarding module, kept the same as SimplyFly's copy |
| `src/pyservices/client.ts`, `src/service/axios.ts`, `src/service/crypto.ts`, `src/context/AuthService.ts` | Copied unchanged from SimplyFly's frontend: API clients, token refresh, encryption, sign-in calls |
| `src/pages/forgotpasswordpage/` (ForgotPassword, Input, Services), `src/auth/AuthRedirect.tsx`, `src/images/plane_.png` | Copied unchanged from SimplyFly's frontend: password recovery |
| `src/pages/login/`, `src/pages/layout/Layout.tsx` | From SimplyFly's frontend, changed for onboarding: no sign-up link, "Airport onboarding" as the tagline, no stats, Forgot Password? under the Login button |
| `src/context/Auth/` | A slim AuthProvider: SimplyFly's sign-in flow and `login` contract without its socket, alerts and countries; admin and superadmin accounts only |
| `src/App.tsx` | Routes: `/login`, `/forgot`, `/onboarding/*` (signed in only); `/dashboard` → `/onboarding` because the login page lands there; anything else → `/onboarding` |

## Keeping the module in step with SimplyFly

The module and the files marked "copied unchanged" above must stay the same in both repos, so a change can be copied
either way. `Login.tsx` and `Layout.tsx` differ on purpose.
`tsconfig.app.json` uses SimplyFly's `isolatedModules` (not `verbatimModuleSyntax`) so the copies compile unchanged,
and `eslint.config.js` relaxes `no-explicit-any` for them only.
The module was copied from SimplyFly's frontend at commit `f90290f`. The only addition since is `shell.tsx`: the
hosting app may replace the "Back to SimplyFly" link (here with Log out). Without it, the module behaves exactly as
inside SimplyFly.
