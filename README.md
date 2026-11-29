# diary-v3 — Trade basic

Trade basic is an investment decision diary built with React Router SSR, Hono, PostgreSQL, and Drizzle. It ties entries, executed trades, company research, reminders, and follow-up reviews together alongside public calculators, research tools, and articles.

Start with the [documentation index](docs/README.md), [product scope](PRODUCT.md), or [current architecture](docs/architecture.md).

## Status and release gates

Local acceptance and code audits are recorded in the [acceptance report](docs/features/all-tickets-acceptance-2026-09-25.md), [2026-09-27 audit](docs/audits/project-cleanup-2026-09-27.md), [2026-10-23 code-review corrections](docs/audits/code-review-fixes-2026-10-23.md), and [2026-10-25 coverage baseline](docs/audits/coverage-baseline-2026-10-25.md). These are scoped local checkpoints, not production cutover approval. Research Studio live-source acceptance, AI Reports beta release, and native device delivery have separate gates; see [CI/CD notes](docs/operations/ci-cd-notes.md) for blocking vs. advisory checks.

## Local development

Target **Node.js 24** (matching the Docker and API build runtime), npm, and Docker Compose. The package minimum and source CI runtime are Node.js 22.23.4; newer release lines require October 2026 patched versions (`24.22.1+`, `26.12.1+`). Local ports are `3100` (Web), `3101` (API), and `55433` (PostgreSQL).

```sh
npm ci
docker compose -p diary-v3-dev up -d postgres
cp .env.example .env
```

Set `JWT_SECRET` in `.env` to a random secret of at least 32 characters (remaining local defaults are in [.env.example](.env.example)), then run migrations, seed static definitions, and start the dev servers:

```sh
npm run db:migrate
node --env-file-if-exists=.env --import tsx scripts/seed-system.ts
npm run dev
```

Open [the local Web app](http://127.0.0.1:3100) to register and sign in. `seed-system.ts` is idempotent and does not create user accounts or fetch market quotes. Public tools query external providers in normal dev mode, while automated tests use controlled fixtures. See the [environment contract](docs/operations/environment-contract.md) for provider keys and optional Redis, AI, Research, translation, and email workers.

## Verification

Run source and PostgreSQL checks from the repository root:

```sh
npm run contracts:check
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
npm run build
npm run manifests:check
```

Integration tests create and drop unique temporary databases on local PostgreSQL, so the DB role needs create/drop privileges. The test harness rejects non-loopback hosts, reads exported `DATABASE_URL` or the loopback default (without auto-loading `.env`), and must never touch real user data or production services. Redis rate-limit tests are covered in the [rate-limit runbook](docs/runbooks/rate-limiting.md).

Install Playwright browsers once, then run E2E suites sequentially (they share fixture ports `3200`/`3201`):

```sh
npx playwright install chromium webkit
npm run test:e2e
npm run test:e2e:webkit:critical
npm run test:e2e:release
```

`test:e2e:release` requires a prior `npm run build`. The WebKit critical suite blocks service workers and does not cover PWA behavior; browser runs may update checked-in visual evidence. Native package/proof checks and backup/restore drills live in the [native guide](docs/native/native-proof.md) and [operations guide](ops/k8s/README.md).

## Repository map

| Path | Responsibility |
| --- | --- |
| [apps/web](apps/web/) | React Router SSR, browser UI, i18n, and PWA |
| [apps/api](apps/api/) | Hono API, authorization, business services, realtime, and workers |
| [packages/contracts](packages/contracts/) | Runtime schemas and OpenAPI definitions |
| [packages/api-client](packages/api-client/) | Generated protocol types and an injectable standard-fetch client |
| [packages/domain](packages/domain/) | Portable rules and calculations |
| [packages/db](packages/db/) | Drizzle schema, SQL migrations, and database access |
| [proofs/native](proofs/native/) | Isolated Expo consumer proof with its own lockfile |
| [tests](tests/) | Synthetic unit, PostgreSQL integration, parity, and browser evidence |
| [ops/k8s](ops/k8s/) | Deployment, migration, jobs, and restore procedures |

Parity uses the [sanitized frozen baseline](docs/parity/README.md), and deliberate legacy fixes are tracked in [ADR-0001](docs/adr/0001-parity-baseline-and-contract-corrections.md). Historical scope lives in the [original plan](PLAN.md) and [immutable rebuild PRD](.scratch/diary-v3-rebuild/PRD.md).
