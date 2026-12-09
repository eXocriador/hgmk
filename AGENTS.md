# hgmk — guide for agents and contributors

A portal for a college or school: live quizzes (Arena), a weather forecast league, announcements, events, info pages,
materials and a valentine box. One Node process: a Fastify API with a Socket.IO game server, serving a Vite + React
SPA; Postgres keeps everything, uploads live on disk. Read `README.md` for what it does and the security model; this
file is how to work in the code.

## Code map

| path | what |
|---|---|
| `apps/api/src/index.ts` | boot: env, site file, database pool, auth, routes, Arena, demo seed, shutdown |
| `apps/api/src/env.ts` | every setting, read only here (`lib/env.ts` is the schema reader); `.env.example` lists the common ones |
| `apps/api/src/site.ts` | the site file (`SITE_FILE`): branding, league city, privacy page; fills the `%SITE_*%` placeholders of `index.html` |
| `apps/api/src/server.ts` | Fastify: security headers, health, `/api/account/me`, `/api/site`, error handler (no error text in a 5xx), static SPA, `CLIENT_ROUTES` |
| `apps/api/src/auth/` | sign-in: `token.ts` (admin token), `oidc.ts` (generic OIDC, PKCE, back-channel logout, refresh), `jwt.ts` (ID-token checks), `sessions.ts` and `store.ts` (server-side sessions), `crypto.ts` (cookies, safe redirect paths, AES-GCM), `account.ts` (provider-signed erase and export); `index.ts` holds `roleOf` |
| `apps/api/src/account-data.ts` | what erase and export mean for this app's data (an admin's quizzes, games, posts) |
| `apps/api/src/routes/` | the HTTP API: `context.ts` (who asks, errors, `requireAdmin`), `players.ts` (profiles by browser key), `portal.ts` (posts, events, pages, materials, files), `arena.ts` (quiz editor, archive, ranking, practice), `play.ts` (solo play), `league.ts` (forecasts, Open-Meteo), `tiles.ts` (map tile cache), `valentines.ts` and `media.ts` (the box, byte-sniffed uploads), `home.ts` |
| `apps/api/src/arena/` | the live game: `game.ts` (phases, scoring, reconnect; pure), `socket.ts` (Socket.IO lobby, host and players), `store.ts` (results to Postgres) |
| `apps/api/src/demo/seed.ts` | demo content on an empty database (`DEMO_CONTENT=true`) |
| `apps/api/src/i18n/` | Ukrainian user-facing text of the API, the demo content (`uk.demo.ts`) and the default privacy page |
| `apps/api/src/testing/` | test helpers: a fresh database per suite, an in-process OIDC issuer |
| `apps/api/db/migrations/` | dbmate SQL migrations, applied before the service starts |
| `packages/protocol` | types and schemas shared by api and web: questions, game messages, scoring, player identity, quiz themes |
| `apps/web/src/` | Vite + React 19 + Tailwind 4. `screens.ts` one lazy chunk per screen, `App.tsx` routes and layout, `pages/` portal screens, `arena/` host, player and solo play, `admin/` editor and moderation, `lib/` data, auth, site, `ui/` the UI parts (`ui/README.md`), `i18n/` every UI string |
| `e2e/` | Playwright smoke of the QR flow against a running stage container (`run.sh`, usage in its header) |
| `scripts/notices.mjs` | third-party notices of the SPA, generated at image build |

New work, start from the closest existing one and follow its shape:

| new | start from |
|---|---|
| a page | `apps/web/src/pages/ValentinesPage.tsx` + its line in `apps/web/src/screens.ts` and route in `apps/web/src/App.tsx`; a new top-level path also goes into `CLIENT_ROUTES` in `apps/api/src/server.ts` |
| an API area | `apps/api/src/routes/valentines.ts`, tested in `apps/api/src/valentines.test.ts` |
| an admin screen | `apps/web/src/admin/ValentinesAdmin.tsx` |
| a question type | `packages/protocol/src/questions.ts` (schema, public shape, answer check) and `scoring.ts`, then the editor and the play screens |
| a migration | the newest file in `apps/api/db/migrations/` (`<timestamp>_<name>.sql`, `-- migrate:up` / `-- migrate:down`) |
| a setting | a line in `apps/api/src/env.ts` (with `describe`), mapped in `readEnv`, listed in `.env.example` if common |
| a UI part | `apps/web/src/ui/` (`ui/README.md` lists what exists) |

## Commands

Node 24, pnpm through corepack, Docker for Postgres, the image and e2e.

```bash
corepack enable && pnpm install         # the workspace (apps/*, packages/*)
pnpm lint                               # oxlint on every package (.oxlintrc.json), --deny-warnings
pnpm typecheck                          # tsc --noEmit in every package
pnpm test                               # vitest; Postgres suites skip without TEST_DATABASE_URL
TEST_DATABASE_URL=postgresql://postgres:test@localhost:5432/hgmk_test pnpm test
pnpm build                              # api bundle (esbuild) + web (vite, with an entry JS budget)
docker build -t hgmk .                  # runs lint, typecheck and tests again in its stages
docker compose up --build               # the quick start (README)
e2e/run.sh <stage container>            # Playwright smoke; it writes to the database: never against production
pnpm dev:api / pnpm dev:web             # local run; dev:web proxies the API
```

CI (`.github/workflows/ci.yml`) runs lint, typecheck, the migrations with dbmate, the tests with Postgres, the build,
a dependency audit, the image build and a boot of the compose quick start.

## Conventions

- TypeScript `strict` with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`; no `any`, no `@ts-ignore`.
  A lint disable is `oxlint-disable-next-line <rule>` with its reason on the line above.
- **i18n rule**: the interface and every message to users are in Ukrainian, and Ukrainian text lives only in i18n
  files: `apps/web/src/i18n/*`, `apps/api/src/i18n/*`, `packages/protocol/src/i18n/*`, `e2e/i18n/*`. Code, comments,
  tests, logs and docs are in English; a test that checks UI text imports the string from i18n.
- Every setting comes from `env.ts`; nothing else reads `process.env`. No default names a real host or provider;
  deployment-specific branding goes into the site file.
- `packages/*` know nothing of the product: no `process.env`, no route names. An app never imports another app's
  source (the lint rule `no-restricted-imports` holds it).
- API errors answer `{ detail: { code, message } }` (`routes/context.ts`); a 5xx never carries the error's own text.
- Live game state is in process memory (`apps/api/src/arena`); answers go straight to Postgres, and a restart marks
  live games `aborted`. Deploy between games.
- A menu section shows only when it has content (`/api/me` → `sections`).
- Static site files (icons, `robots.txt`, the link-preview image) go in `apps/web/public/`.
- Tests are named by behaviour and sit next to the module; database tests use `testing/db.ts` (a fresh database per
  suite). Example hosts are `example.com` or the `.example` TLD.
- Commits: one line in the imperative, English, no prefix. One logical change per commit; the tree is green after
  each.

## Security invariants (do not weaken)

- **Admin is one rule.** `roleOf` (`apps/api/src/auth/index.ts`) maps a level to `admin` or `user`; every admin
  route calls `requireAdmin` and the Arena host socket reads the same `principal.role`. `routes.test.ts` walks every
  registered `/api/*` route: anonymous 401, signed-in non-admin 403 on admin routes. A new admin route keeps it green.
- **Players' keys are stored only as SHA-256.** The browser sends the key in the `x-hgmk-player` header (HTTP) and
  `auth.player` (socket). Public pages show other players by initials only (`shortName`).
- **Sign-in.** `AUTH_MODE` is `token` or `oidc`, never off. A half OIDC config, a leftover OIDC value in token mode
  or a secret under 32 characters refuses the start. In OIDC mode with a level claim, a missing or unknown level is
  a refusal. Sign-in POSTs must be same-origin JSON; redirect targets go through `safePath`.
- **Cookies.** Sessions are server-side rows (`account_sessions`, the cookie's SHA-256); the cookie is `__Host-`
  prefixed, `HttpOnly`, `SameSite=Lax`, `Secure` (`SECURE_COOKIE` follows the scheme of `SITE_URL`).
- **Uploads** are typed by their first bytes (`routes/media.ts`), never by name or declared type; location metadata
  is stripped; valentine media are admin-only. Admin files are served with `nosniff` and as downloads unless they
  are an image or a PDF.
- **Headers.** Every answer carries the CSP of `securityHeaders` (`server.ts`); `script-src` stays `'self'`.
- **Demo content** is inserted only when `DEMO_CONTENT=true`, the `demo_seeded` marker is absent and `quizzes` is
  empty (`demo/seed.ts`), under an advisory lock.
- **Secrets** come only from the environment and are never logged (the request log drops query strings); refresh
  tokens are encrypted at rest (AES-256-GCM).

## What not to break

- Cookie name (`hgmk_session`), the session tables and the HKDF labels: changing them signs everyone out. The
  `x-hgmk-player` header and the browser storage keys: changing them loses every player's profile.
- Migrations are append-only: never edit the SQL of an applied migration, add a new one.
- The HTTP and socket contracts the SPA uses: add fields, do not rename them.
- The image runs as a non-root user; its healthcheck is `/health/live`.
