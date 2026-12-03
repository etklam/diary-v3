# Documentation index

Reviewed against repository source on 2026-09-27. The product is **Trade basic**; repository and infrastructure names remain `diary-v3`.

## Start here

| Need | Read |
| --- | --- |
| Install, run, and verify locally | [Project README](../README.md) |
| Understand current capabilities and limits | [Product](../PRODUCT.md) |
| Navigate runtimes, packages, and data boundaries | [Architecture](architecture.md) |
| Implement or review the UI | [Current design system](../DESIGN.md), [scoped design records](design/), and the [design changelog](design/CHANGELOG.md) |
| Understand accepted technical decisions | [ADRs](adr/) |
| Configure and operate a deployment | [Environment contract](operations/environment-contract.md), [CI/CD](operations/ci-cd-notes.md), and [K3s guide](../ops/k8s/README.md) |
| Check local engineering evidence | [2026-09-27 cleanup audit](audits/project-cleanup-2026-09-27.md), [2026-10-23 code-review corrections](audits/code-review-fixes-2026-10-23.md), [2026-10-25 coverage baseline](audits/coverage-baseline-2026-10-25.md) |

## Document authority and status

- **Current guides:** README, PRODUCT, DESIGN, architecture, feature guides, and runbooks describe implemented behavior and operating rules.
- **Approved scope and decisions:** the [original plan](../PLAN.md), [immutable rebuild PRD](../.scratch/diary-v3-rebuild/PRD.md), [Guru Portfolio extension](../.scratch/guru-portfolio/PRD.md), and ADRs record intent and architectural rulings.
- **Dated evidence:** acceptance reports, audits, design reviews, smoke logs, and screenshots apply only to their recorded revision, environment, and scope.
- **Frozen parity inputs:** the [sanitized source archive and manifest](parity/README.md) are the baseline for parity work; do not substitute a live `diary-vue` checkout.

Core rebuild and numbered tickets have local acceptance, but production cutover and several extension gates remain separate — notably AI Reports beta readiness, Research Studio live sources/full-report publication, native device delivery, and hosted deployment evidence. PR CI runs source checks and integration tests (enforced via Forgejo branch protection), while browser suites run nightly; see [CI/CD notes](operations/ci-cd-notes.md).

## Feature guides

| Area | Current guide and related decision |
| --- | --- |
| Public tools and private actions | [Tools access matrix](tools-access-matrix.md) |
| Public and Member articles | [Product access model](../PRODUCT.md#article-access-model), [rollout boundary](../ops/k8s/production/README.md#article-access-release-boundary) |
| Article translations | [Translation guide](article-translations.md), [search decision](adr/0016-public-article-translation-search.md), [automatic admission](adr/0017-automatic-translation-admission.md) |
| Manual AI reports | [AI Reports V1](features/ai-reports-v1.md), [ADR-0014](adr/0014-manual-ai-reports.md), [runbook](runbooks/ai-reports.md) |
| Shared AI prompt registry | [Shared prompt management](shared-prompt-management.md), [design brief](design/shared-prompt-management-brief.md) |
| Guru portfolios and institutional research | [Guru Portfolio extension](../.scratch/guru-portfolio/PRD.md), [portfolio analytics](institutional-analytics.md), [consensus and sector rules](guru-consensus.md), [portfolio-history ticket](../.scratch/guru-portfolio/issues/07-portfolio-history-activity.md), [research design brief](design/guru-research-brief.md), [intelligence design brief](design/guru-intelligence-brief.md), [AI analysis](guru-analysis.md), [institutional operations](institutional-operations.md), [follows, alerts and journal context](guru-follow-notifications.md) |
| Admin research | [Research Studio](features/research-studio.md), [ADR-0015](adr/0015-research-studio.md), [method bundle](research-method/README.md), [source-use review](research-method/source-policy-review.md) |
| Account email | [Verification, recovery, and SMTP runbook](runbooks/account-email.md) |
| Abuse controls | [Memory/Redis rate limiting](runbooks/rate-limiting.md) |
| Market jobs | [Rotation and Market State CLI](rotation-cli.md) |

Core diary, trading, sharing, auth, and market semantics are mapped in the [frozen parity inventory](parity/README.md) and [ADRs](adr/), with runtime boundaries summarized in [architecture](architecture.md).

## Native readiness

- [Native proof guide](native/native-proof.md): prerequisites, commands, session behavior, and scope.
- [Package artifacts](native/package-artifacts.md): packing, provenance, and external consumer verification.
- [App-ready audit](native/app-ready-audit.md): evidence and deferred mobile-delivery boundaries.
- [Proof workspace README](../proofs/native/README.md): isolated Expo consumer setup.

Package export and the API consumer proof do not cover native binaries, simulator/device runs, app-store release, push, or offline writes.

## Operations

- [Environment contract](operations/environment-contract.md) and [example environment](../.env.example).
- [CI/CD notes](operations/ci-cd-notes.md): triggers, pre-merge vs. advisory gates, artifacts, and deployment behavior.
- [Monitoring and alerting](operations/monitoring.md): the API metrics endpoint, example scrape config, and suggested alerts.
- [End-to-end flakiness](operations/e2e-flakiness.md): per-run flake budget, retry policy, and quarantine rules.
- [K3s operations](../ops/k8s/README.md): images, seed, migration, scheduled jobs, backup/restore, and local exercises.
- [Production overlay](../ops/k8s/production/README.md): configuration, release/rollback, article rollout, and worker boundaries.
- [Account email](runbooks/account-email.md), [AI Reports](runbooks/ai-reports.md), and [rate limiting](runbooks/rate-limiting.md) runbooks.

Runbooks specify commands to run; dated smoke reports record what was actually tested.

## Acceptance and historical evidence

| Record | What it establishes |
| --- | --- |
| [2026-09-27 project audit](audits/project-cleanup-2026-09-27.md) | Security/resource fixes, dependency checks, test results, restore drill, synthetic performance, and open capacity/CI limits |
| [2026-10-23 code-review corrections](audits/code-review-fixes-2026-10-23.md), [2026-10-25 coverage baseline](audits/coverage-baseline-2026-10-25.md) | Scoped follow-up fixes and measured unit-only coverage floors |
| [2026-09-25 all-ticket acceptance](features/all-tickets-acceptance-2026-09-25.md) | Core and follow-up ticket execution, keeping AI/Research external gates separate |
| [Original core release report](parity/final-release-report.md) | 2026-09-06 core rebuild and frozen performance checkpoints |
| [Frozen baseline](parity/README.md) and [performance record](parity/performance-baseline.md) | Reproducible source inputs and original workload evidence |
| [Research Studio acceptance](features/research-studio-acceptance.md) | Offline/synthetic workflow acceptance and live-source boundary |
| [Deployment exercise](operations/deployment-59-smoke.md), [restore exercise](operations/restore-60-smoke.md), [staging smoke](operations/staging-smoke.md) | Recorded environment, commands, and limits for those runs |
| [Core workflow RC1](acceptance/core-workflow-rc1.md), [RC2](acceptance/rc2.md) | Point-in-time release-candidate checkpoints |
| [UI/UX audit](audits/uiux-polish-report.md), [page matrix](audits/uiux-page-matrix.md), [design evidence](design/) | Scoped visual/interaction reviews (active rules live in `DESIGN.md`) |
| [Static bottleneck review](reviews/2026-09-14-static-bottleneck-remediation.md) | Dated investigation and remediation evidence |

Note that `/tmp` and `.impeccable` paths referenced in older reports may be host-local artifacts rather than checked-in files; rely on the linked repository evidence and documented commands.

## Contributor and agent workflow

Follow [AGENTS.md](../AGENTS.md), [domain documentation](agents/domain.md), [issue-tracker conventions](agents/issue-tracker.md), and [triage labels](agents/triage-labels.md). The [local ticket index](../.scratch/diary-v3-rebuild/ISSUES.md) separates planning triage from execution evidence. Read the relevant spec before changing behavior, leave immutable PRDs and frozen evidence untouched, and document deliberate behavior fixes in an ADR with regression tests.

The [deployment acceptance direction](agents/deployment-acceptance.md) and [final performance acceptance direction](agents/final-performance-acceptance.md) are historical ticket instructions; use current runbooks for commands and dated reports for execution records.
