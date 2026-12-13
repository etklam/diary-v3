# Integration Coverage Baseline — 2026-12-13

Recorded to close the open integration coverage gap noted in
[coverage-baseline-2026-10-25.md](./coverage-baseline-2026-10-25.md) for the security- and
ledger-critical API persistence modules (`apps/api/src/auth-session.ts` and
`apps/api/src/ledger.ts`), after the Wave 1–5C architectural refactoring and migration `0066`.

## Command

```bash
npm run test:integration:coverage
# = vitest run tests/integration --config vitest.integration-coverage.config.ts
```

Executed against a disposable local PostgreSQL instance **without** `RATE_LIMIT_TEST_REDIS_URL`
so the measured numbers and enforced floors remain valid on PostgreSQL-only CI runners.

- Provider: `@vitest/coverage-v8@5.0.0` (`coverage.enabled: true` in `vitest.integration-coverage.config.ts`)
- Scope: `apps/api/src/**/*.ts`, `packages/db/src/**/*.ts` (excluding `apps/api/src/*-cli.ts`, `**/*.d.ts`)
- Result: 111 test files passed, 1 skipped (`rate-limit-redis.test.ts` without Redis); 472 tests passed, 2 skipped

## The Measurement

| Area / Module | Lines | Branches | Functions | Statements |
| --- | --- | --- | --- | --- |
| `apps/api` (included files) | 79.45% | 63.60% | 82.04% | 74.87% |
| `packages/db` (included files) | 64.35% | 63.16% | 41.64% | 64.67% |
| **Total (Integration Scope)** | **78.96%** | **63.59%** | **78.79%** | **74.58%** |

Named security- and correctness-critical persistence modules (previously invisible at
13.5% / 0.0% in unit-only scope):

| Module | Lines | Branches | Functions | Statements |
| --- | --- | --- | --- | --- |
| `apps/api/src/auth-session.ts` | **95.51%** | **85.47%** | **96.29%** | **90.34%** |
| `apps/api/src/ledger.ts` | **92.59%** | **88.37%** | **93.33%** | **91.66%** |

## Floors Set

Following the methodology in [coverage-baseline-2026-10-25.md](./coverage-baseline-2026-10-25.md),
each floor in `vitest.integration-coverage.config.ts` is the measured integer percentage
rounded down by 3 to 5 points so ordinary refactoring does not trip the gate while a real
exercise collapse fails immediately:

| Scope | Floor (lines / branches / functions / statements) |
| --- | --- |
| Global (`apps/api/src/**/*.ts` + `packages/db/src/**/*.ts`) | 75 / 60 / 75 / 70 |
| `apps/api/src/auth-session.ts` | 91 / 81 / 92 / 86 |
| `apps/api/src/ledger.ts` | 88 / 84 / 89 / 87 |
