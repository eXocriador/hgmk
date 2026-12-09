# Security

## Reporting a vulnerability

Please report it privately through GitHub: **Security → Report a vulnerability** on this repository (private
vulnerability reporting). Do not open a public issue for it. Say what an attacker can do, from where, and how to
reproduce it; a proof of concept against your own deployment is welcome, never against someone else's.

You get an answer within a week. Fixes land on `main`; there are no maintained release branches.

## What hgmk trusts and what it does not

| | trusted | not trusted |
|---|---|---|
| **People** | the admin: the holder of `ADMIN_TOKEN` (token mode), or whoever the OIDC provider lets in as `owner` / `admin` | players (anyone with a browser key), signed-in non-admins (`member`), anonymous visitors |
| **Machines** | the Postgres server; the OIDC provider's signed tokens and discovery document | every request from a browser, including the player key it carries; uploaded files |
| **Network** | the internal network between the app and Postgres | the public internet; Open-Meteo and the OpenStreetMap tile server are used for data only, at fixed URLs |

Players are deliberately anonymous: no account, no password, no email. A player is whoever holds the random key in
their browser. That is enough for a quiz and a forecast; it is not an identity.

## What the design guarantees

- Every admin route and the Arena host socket require a session whose level maps to `admin` through one function
  (`roleOf`); without a session they answer 401, for a signed-in non-admin 403. A test walks every registered
  `/api/*` route to keep it so.
- Sessions are server-side rows found by the SHA-256 of the cookie; the cookie is `__Host-` prefixed, `HttpOnly`,
  `SameSite=Lax` and `Secure`. Sign-in POSTs must be same-origin JSON.
- Every state-changing `/api/*` request (not GET or HEAD) that carries the session cookie must send an `Origin`
  equal to the origin of `SITE_URL`, or it gets `403` before any route runs; the Arena socket refuses such a
  handshake the same way. `SameSite=Lax` alone would let a sibling subdomain (same site, another origin) act with an
  admin's cookie. The provider's signed back-channel calls (`/api/account/<name>/logout`, `erase`, `export`) carry
  no cookie and are outside the rule; players send their key in a header, never a cookie, and are not affected.
- `ADMIN_TOKEN` and `SESSION_SECRET` must be at least 32 characters; a half OIDC configuration or an OIDC value left
  in token mode stops the start. Five wrong admin tokens a minute from one address get `429`.
- OIDC: authorization code flow with PKCE, state and nonce; ID tokens verified against the provider's discovered
  keys, issuer and audience; with a level claim configured, a missing or unknown level is a refusal.
- Player keys are stored only as SHA-256. Public pages (results, rankings, the league) show players by initials.
- Uploads are typed by their first bytes, never by file name or declared type. Valentine media are limited to
  images, video and audio, stripped of location metadata (EXIF, XMP, a phone video's user data) and served to the
  admin only. Admin files are served with `nosniff`, and as a download unless they are an image or a PDF.
- The server makes outbound requests only to fixed hosts (the weather API and the map tile server), to the OIDC
  issuer the operator configures and the endpoints its discovery document names, and to Sentry when `SENTRY_DSN` is
  set; no request URL comes from a user.
- Answers are checked on the server only. Before the reveal a player sees no right answer: an ordering question's
  items carry ids drawn from a secret permutation, so an id never tells an item's place.
- Every response carries a Content-Security-Policy (`default-src 'self'`, `script-src 'self'`, `object-src 'none'`,
  `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, a referrer policy and a
  permissions policy. A 5xx answer never carries the error text.
- Secrets come only from the environment and are never logged (the request log drops query strings); refresh tokens
  are encrypted at rest with AES-256-GCM.
- The image runs as a non-root user; the bundled compose drops every capability, sets `no-new-privileges`, keeps
  Postgres on an internal network and publishes the app on `127.0.0.1` only.

## Known limits

- **A player key is a bearer secret.** Whoever copies it from a browser's storage is that player. Players hold
  nothing but a name, an avatar, game results, forecasts and their own valentines, so the design accepts it.
- **Rate limits are in memory**: admin token tries (five a minute per address), profile creation (300 per ten
  minutes per address, so a whole classroom behind one NAT can join) and valentines (per player and per address).
  An IPv6 address counts as its /64. They reset on restart and are per process.
- **The valentine media quota is shared.** Media of all valentines together are capped at 4 GiB, and one address
  may send up to 120 valentines an hour (a classroom behind one NAT), each up to 50 MiB. A determined client can fill
  the quota within an hour; text valentines keep working, and deleting the spam in moderation frees the space.
- **The map tile budget is shared**: at most 600 tiles an hour are fetched from OpenStreetMap for the whole site, as
  its tile policy asks. Anyone can spend it by asking for uncached tiles; cached tiles keep being served.
- **A live game has no player cap.** Anyone who can reach the site can see open lobby PINs (`/api/arena/live`) and
  join: a game is meant for the room in front of the projector, and the host can remove a player.
- **Behind a reverse proxy, `TRUST_PROXY` must be set** (`1` behind one proxy, or the proxy's CIDRs). Without it
  every client shares the proxy's address: one attacker's wrong tokens lock the admin sign-in for everyone, and the
  per-address limits treat the whole site as one client. Set it only when a proxy is really in front: otherwise a
  client could choose its own address through `X-Forwarded-For`. The bundled `compose.yaml` has no proxy.
- **Player text is not filtered.** Names, typed answers (word cloud) and valentines are shown as written; names and
  answers appear on the projector during a game. Valentines pass the admin's moderation before the projector shows
  them; names and answers do not.
- **Uploads are stored unencrypted** on the data volume. Valentine media are personal data; back up and delete them
  accordingly.
- **Live games live in process memory.** A restart ends a running game (it is marked `aborted`); results answered so
  far are kept.
- **`DEMO_CONTENT=true` on a public instance** publishes the sample quiz and posts; switch it off before going live
  (it never touches a database that already has a quiz).
