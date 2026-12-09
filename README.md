# hgmk

[![ci](https://github.com/eXocriador/hgmk/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/eXocriador/hgmk/actions/workflows/ci.yml)
[![licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

An open-source portal for a college or school: **live quizzes** on a projector, a **weather forecast league**,
announcements, events, an info directory, materials and a seasonal **valentine box**. It started as the unofficial
student portal of one college and runs there in production; the interface is in Ukrainian.

![The home page of the quick start with its demo content](docs/screenshot.png)

Players never create an account. A profile is a name, a colour and an emoji avatar, kept by a key in the browser;
scanning the projector's QR code leads to one screen with the name already filled in, then the lobby. Only the admin
(who writes content and hosts games) signs in.

## What it does

- **Arena**, live quizzes: the host projects a PIN and a QR code, players join from their phones, questions run in
  phases with a timer and a leaderboard. Seven question types (single choice, multiple choice, a number, a point on
  a map, ordering, a poll and a word cloud), solo or team games, a game archive with results, solo practice of
  published quizzes, and a ranking per school year.
- **Forecast league**: each day players forecast tomorrow's weather in the site's city (maximum and minimum
  temperature, precipitation yes or no, maximum wind); the observed values from Open-Meteo score the forecasts.
- **Portal**: announcements (Markdown), events with an `.ics` feed, info pages, files and materials. A section with
  no content stays out of the menu.
- **Valentine box**: during the window the admin opens, players drop valentines (text, an image, a video or a voice
  note); nothing is public, the admin moderates and shows the approved ones on a projector.
- **Branding as configuration**: name, wordmark, description, city of the league and the privacy page come from one
  JSON file (`SITE_FILE`); without it the portal uses neutral defaults.

## Why, next to the tools you know

- **Kahoot!** and **Quizizz** are hosted services: players' answers and names live on someone else's servers, the
  free tiers limit players or features, and nothing connects a quiz to the rest of a school's life. hgmk runs on
  your own server, has no player cap and no sign-up for players, and keeps games, results and the season ranking next
  to the school's announcements and events.
- **Mentimeter** is built for polls and audience questions in a talk, not for a competitive game with a ranking.
- **Rahoot**, the open-source Kahoot clone, is the closest relative: hgmk's live game engine is adapted from it (see
  `NOTICE`). Rahoot plays quizzes from config files; hgmk adds a quiz editor, stored results, more question types,
  teams, solo practice, a ranking, and the portal around them.

hgmk is a whole portal, not a quiz widget. If all you need is one quiz in one lesson, a hosted tool is less work.

## Quick start

Docker with Compose v2.

```bash
cp .env.example .env
# Fill ADMIN_TOKEN and SESSION_SECRET in .env: openssl rand -hex 32 for each.
docker compose up --build
```

Open http://localhost:3000. With `DEMO_CONTENT=true` (the default of `.env.example`) an empty database gets a sample
quiz with every question type, two announcements, an event and an info page, once. Sign in at
http://localhost:3000/login with `ADMIN_TOKEN`, open the admin area, and host the sample quiz in Arena; a second
browser or a phone on the same network joins with the PIN.

Use exactly the address in `SITE_URL`: a sign-in or an admin's change from `127.0.0.1` when `SITE_URL` says
`localhost` is refused as another origin.

## Configuration

Every setting is described in `apps/api/src/env.ts`; `.env.example` lists the common ones. The bundled
`compose.yaml` has no proxy in front (the app is published on `127.0.0.1:3000`); once you put one in front for TLS,
set `SITE_URL` to its https address and `TRUST_PROXY`.

| setting | what |
|---|---|
| `SITE_URL` | public origin of the portal, e.g. `https://portal.example.com` (default `http://localhost:3000`) |
| `SECURE_COOKIE` | the `Secure` cookie flag; unset, it follows `SITE_URL` (https: `true`, http: `false`); `false` with an https `SITE_URL` refuses the start |
| `TRUST_PROXY` | proxies in front that set `X-Forwarded-For`: a hop count or CIDRs (default `0`, none). **Required behind a reverse proxy** (`1` behind one): without it every client has the proxy's address, so one wrong token locks the admin sign-in for everyone and the per-address limits count the whole site as one client |
| `TILE_CACHE_MAX_MB` | disk cap of the map tile cache (default `512`); past it the tiles that expire first are removed |
| `SESSION_SECRET` | at least 32 characters; a new value signs everyone out |
| `AUTH_MODE` | `token` (default) or `oidc`, see below |
| `ADMIN_TOKEN` | token mode: the admin's sign-in token, at least 32 characters |
| `OIDC_*` | OIDC mode: issuer, client, scopes, who is an admin |
| `DATABASE_URL` | Postgres (the bundled compose sets it) |
| `DATA_DIR` | uploads and the map tile cache (default `/app/data`) |
| `SITE_FILE` | the branding file, see below (default: neutral built-in values) |
| `CONTACT_EMAIL` | shown on the site and sent in the map tile fetcher's User-Agent |
| `DEMO_CONTENT` | `true`: sample content on an empty database, once (default `false`) |
| `SENTRY_DSN` | optional error reporting |

### Site file

`SITE_FILE` names a JSON file; every key is optional and an unknown key stops the start. `site.example.json` is a
starting point; mount its folder in `compose.yaml` (the commented line under `app.volumes`).

| key | what |
|---|---|
| `name`, `shortName`, `title` | full name, short name, `<title>` (default: `name`) |
| `wordmark` | the two lines of the brand in the header |
| `description`, `ogDescription` | meta and link-preview descriptions |
| `locale` | e.g. `uk_UA`; `<html lang>` is its language part |
| `headline` | the home page heading (default: `name`) |
| `organization`, `website`, `about` | the institution's full name above the heading, its https website, the footer line |
| `contactEmail` | contact address (`CONTACT_EMAIL` wins) |
| `league` | `{ city, latitude, longitude, timezone }` of the forecast league |
| `privacy` | a Markdown file next to the site file, served as the privacy page (default: a generic template) |
| `ogImage` | a PNG next to the site file, the link-preview image (default: a neutral built-in one) |
| `imgSources` | extra `https://` image origins allowed by the Content-Security-Policy |

### Sign-in

- `AUTH_MODE=token` (default): one admin who knows `ADMIN_TOKEN`. Five wrong tries in a minute from one address get
  `429`. The address is the socket peer unless `TRUST_PROXY` names the proxies in front. A new `ADMIN_TOKEN` ends
  every token session.
- `AUTH_MODE=oidc`: any OpenID Connect provider (code flow with PKCE, endpoints from discovery). Set `OIDC_ISSUER`,
  `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`, and register `<SITE_URL>/api/account/callback/<OIDC_NAME>` as the
  redirect URI. Who is an admin: with `OIDC_LEVEL_CLAIM`, the provider's claim (`owner` and `admin` are admins,
  `member` signs in without admin rights, a missing value is refused); without it, the verified addresses in
  `OIDC_ADMIN_EMAILS`. With `offline_access` in `OIDC_SCOPES` the session is re-checked with the provider every
  10 minutes; back-channel logout is at `/api/account/<OIDC_NAME>/logout`.

A half OIDC configuration, an OIDC value left over in token mode, or a secret shorter than 32 characters stops the
start with a message naming the variable.

## Security model

- **Players are anonymous by design.** A player is a row with a name, a colour and an avatar; the browser holds a
  random key and the database stores only its SHA-256. Public pages show other players by initials only.
- **Only the admin signs in**, and every write of content, every admin read and the host's game socket check one
  rule (`roleOf` in `apps/api/src/auth/index.ts`). Sessions are server-side rows; the cookie is `__Host-` prefixed,
  `HttpOnly`, `SameSite=Lax` and `Secure`, and a write or a game socket that carries it must come from the origin
  of `SITE_URL`.
- **Uploads are checked by their bytes**, not their names: the valentine box keeps images, video and audio only,
  strips location metadata, and serves them to the admin only. Admin files are served with `nosniff`; anything but
  an image or a PDF is a download.
- **Every response** carries a Content-Security-Policy (`script-src 'self'`, `frame-ancestors 'none'`),
  `X-Frame-Options: DENY`, `nosniff`, a referrer and a permissions policy. A 5xx answer never carries the error text.
- **Secrets** come only from the environment and are never logged; refresh tokens are encrypted at rest
  (AES-256-GCM).

Threat model, guarantees and known limits: `SECURITY.md`.

## Development

Node 24, pnpm (through corepack), Docker for Postgres and the image. Setup, checks and the database tests:
`CONTRIBUTING.md`. The code map, where new work starts and the invariants a change must keep: `AGENTS.md`.

```bash
corepack enable && pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm dev:api   # :3000, needs DATABASE_URL, SESSION_SECRET and ADMIN_TOKEN
pnpm dev:web   # Vite, proxying the API
```

## Licence

MIT, see `LICENSE`. Third-party notices: `NOTICE`.
