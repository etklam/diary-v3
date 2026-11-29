# Product

<!-- impeccable:product-schema 1 -->

Product scope reviewed against repository source on 2026-09-27. Use the [documentation index](docs/README.md) to separate current guides, ADRs, and dated acceptance reports.

## Platform

web

## Stack

TypeScript npm-workspace monorepo with React Router Web SSR, a Hono API, PostgreSQL, Drizzle, shared Zod/OpenAPI contracts, and a standard-fetch client. Docker/K3s deployment and restore scripts are in place; runtime boundaries are documented in [architecture](docs/architecture.md).

A separate Expo/React Native proof consumes the shared packages to verify native auth and API calls. It is a proof only — native binaries, push notifications, and offline writes are outside the delivered Web scope.

## Users

Traders and investors who log decisions during market hours, track investment theses, organize trades and holdings, and review outcomes afterward. The rebuild preserves valid workflows from the frozen `diary-vue` baseline without carrying over unverified marketing claims.

## Product Purpose

Entries, trades, theses, research evidence, reminders, and post-trade reviews form a single decision log. Coverage is defined by tested behavior and acceptance records, not page counts.

Deliberate fixes for legacy bugs and technical debt follow [ADR-0001](docs/adr/0001-parity-baseline-and-contract-corrections.md). Post-rebuild extensions keep their own specs and ADRs without mutating the parent PRD.

## Operating Context

- Responsive Web app supporting `zh-TW`, `zh-CN`, and `en`, light/dark/system themes, market color conventions, and per-account timezone settings.
- Private workspace: Diary library, Quick Diary, Timeline, Calendar, Review queue, Trade Plans, Portfolio, Company Hub, Watchlists, reminders, Trading principles, partner sharing, personal achievements and goals, and scoped Agent API keys.
- Public surfaces: Home, Guide, About, Tools, and public Articles (with SSR/SEO). Protected records and member-only article bodies are gated by the API.
- Admin surfaces: articles, users and read-only Diary inventory (excluding private review text), guru portfolios and institutional mappings/filings, ETF definitions, AI configuration, Research Studio, and optional account email.
- PWA support covers app installation and updates; private API data and navigations are never cached as an offline personal store.

## Capabilities and Constraints

- Core rebuild parity is verified locally against the [frozen baseline](docs/parity/README.md). Later checkpoints ([2026-09-25 acceptance](docs/features/all-tickets-acceptance-2026-09-25.md), [2026-09-27 audit](docs/audits/project-cleanup-2026-09-27.md)) document current scope and limits, not blanket production readiness.
- Legacy user data is not migrated automatically; versioned migrations initialize a clean PostgreSQL schema, with static system seeding and disposable backup/restore drills.
- Ownership, partner allowlists, date semantics, decimal precision, and trade-ledger integrity are enforced on the server.
- Native readiness covers shared contracts, portable domain rules, native session handling, package packing, and the isolated Expo proof — not app-store delivery, push, or offline writes.
- One active API replica owns in-process scheduling and realtime events. Optional Redis shares rate-limit counters only and does not support multi-replica API scaling.
- Production cutover requires separate operational execution and evidence; hosted CI still includes advisory gates ([CI/CD notes](docs/operations/ci-cd-notes.md)).

## Brand Commitments

The product name is **Trade basic** (exact casing and spacing); `diary-v3` is the repository and infrastructure name. Visual rules live in [DESIGN.md](DESIGN.md) and supersede the legacy UI.

## Evidence on Hand

- [Frozen source manifest, archive, and inventory](docs/parity/README.md): sanitized `diary-vue` source at the baseline freeze.
- [Core release checkpoint](docs/parity/final-release-report.md): dated original rebuild acceptance.
- [All-ticket acceptance](docs/features/all-tickets-acceptance-2026-09-25.md): subsequent local ticket execution and open release blockers.
- [Cleanup, performance, and security audit](docs/audits/project-cleanup-2026-09-27.md): follow-up audit with measured limits.
- [Design evidence](docs/design/): dated briefs, reviews, and captures (current rules are in `DESIGN.md`).

Parity work references the frozen archive rather than a live checkout of `diary-vue`.

## Product Principles

1. Verify features through observable behavior and tests.
2. Keep entry capture fast; keep reading, holdings, and review workflows structured.
3. Preserve decimal precision, timezone semantics, and sharing boundaries.
4. Keep the API authoritative across Web and native clients.
5. Keep shared contracts and domain math framework-independent.

## Personal Achievements and Goals

Users manually log private milestones (date + text) and browse, edit, or delete them newest-first. Account milestones are user-written records, not auto-detected from portfolio balances.

Goals sit on the same page: free text (e.g., "reach 15% YTD this year") with an optional target date. Status is in progress or achieved; overdue is computed at read time from the target date. Goals display no auto-calculated progress bar because portfolio valuation only covers priced holdings and does not compute YTD returns. Marking a goal achieved prefills a new achievement with the goal's text and date for explicit user confirmation. Both achievements and goals are private and excluded from partner sharing.

## Tools Access Model

Tools are public: guests can run calculations, query public market/SEC data, view charts and filings, copy/export results, and download bounded SEC files or ZIP bundles. Signed-in users run the exact same implementations inside the workspace.

Saving results to a Diary, Trade Plan, Watchlist, evidence log, or reminder requires sign-in. Guest inputs are preserved across sign-in, validated against in-site return paths, and require user confirmation before writing; see the [access matrix](docs/tools-access-matrix.md).

## Article Access Model

Published articles are either Public or Members-only (any authenticated user; there is no paid tier). Public discovery may show explicitly authored teasers and metadata, while Member bodies require server authorization. Draft and Archived articles are restricted to Admin previews. New articles default to Draft and Members-only.

[Article translations](docs/article-translations.md) are optional derivatives with independent status, cost, and access checks. Billing, subscriptions, and paid entitlements are out of scope.

## AI and Research

[AI Reports V1](docs/features/ai-reports-v1.md) supports user-requested period reports with per-account grants, monthly quotas, reviewable data snapshots, and background worker execution. Live-provider, quality, disclosure, and beta operational gates remain separate from local implementation.

[Research Studio](docs/features/research-studio.md) is an Admin workflow backed by a versioned method and deterministic calculator. Offline/synthetic checks are recorded; source rights, live retrieval, budgeted provider runs, and full-report publication remain separately gated.

## Account Operations

Optional [account email](docs/runbooks/account-email.md) handles verification and password recovery via encrypted, allowlisted SMTP and a dedicated worker. Optional [Redis rate limiting](docs/runbooks/rate-limiting.md) shares abuse counters. Neither is needed for standard local Web/API development.

## Accessibility & Inclusion

Target standards are WCAG AA, keyboard navigation, screen-reader semantics, reduced motion, long-form readability, and mobile layouts. Dated browser/visual reviews document what was tested and do not constitute full assistive-technology certification.
