# Contributing

Thanks for looking. Small, focused pull requests are the easiest to review; for anything larger, open an issue first
so we can agree on the shape. Security problems go through `SECURITY.md`, not an issue.

## Set up

Node 24 and pnpm through corepack; Docker for a local Postgres, the image and the e2e run.

```bash
corepack enable
pnpm install
```

`AGENTS.md` has the code map, where new work starts from, and the security invariants a change must keep. To try the
whole thing, follow the quick start in `README.md` (`docker compose up --build`).

## Before you push

```bash
pnpm lint          # oxlint on every package, --deny-warnings
pnpm typecheck
pnpm test
pnpm build
```

The database tests skip without Postgres. To run them, start a throwaway one and point `TEST_DATABASE_URL` at it;
the suites create their own databases from it, and the valentine suite wipes the one you name:

```bash
docker run -d --rm --name hgmk-test-pg -e POSTGRES_PASSWORD=test -e POSTGRES_DB=hgmk_test \
  -p 127.0.0.1:5432:5432 postgres:17-alpine
TEST_DATABASE_URL=postgresql://postgres:test@localhost:5432/hgmk_test pnpm test
docker stop hgmk-test-pg
```

A change to the QR flow or the live game also runs the Playwright smoke against a stage container of the built image
(`e2e/run.sh`, usage in its header); it writes players and a game to that database. CI runs lint, typecheck, the
migrations, the tests with Postgres, the build, a dependency audit, the image build and a boot of the compose quick
start on every pull request.

## Style

- TypeScript `strict` everywhere; no `any` or `@ts-ignore`. A lint disable names its rule and says why on the line
  above.
- The interface is in Ukrainian, and Ukrainian text lives only in the i18n files (`*/i18n/*`); everything else
  (code, comments, tests, logs, docs) is English. A test that checks UI text imports it from i18n.
- Settings only through `apps/api/src/env.ts`; no default that names a real host or provider.
- A new admin route uses `requireAdmin`; the route-table test in `apps/api/src/routes.test.ts` must stay green.
- Tests describe behaviour, one file next to the module it covers. Example hosts are `example.com` or `.example`.
- Comments say why. New dependencies are rare and justified in the pull request: pnpm installs only versions public
  for 7 days and runs no install scripts except esbuild's (`pnpm-workspace.yaml`).

## Commits

One line, imperative, in English, no prefix: `Refuse a valentine larger than the box allows`. One logical change per
commit; the tree is green after each.

## Licence

By contributing you agree that your contribution is licensed under the MIT licence of this repository.
