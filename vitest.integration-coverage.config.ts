import { defineConfig } from 'vitest/config'

// Remote test stores (SSH-tunneled VPS Postgres/Redis) inflate every DB
// round-trip to ~100-150ms, so schema-per-suite provisioning exceeds local
// defaults. Opt in with REMOTE_TEST_DB=1; match vitest.config.ts so the
// integration coverage run has the same remote budget.
const remoteDb = process.env.REMOTE_TEST_DB === '1'

// Integration coverage is measured separately because this suite needs a real
// PostgreSQL instance. The report is the prerequisite for floors on modules
// that are structurally invisible to the unit-only coverage gate, notably
// `apps/api/src/auth-session.ts` and `apps/api/src/ledger.ts`.
// Baseline method: docs/audits/coverage-baseline-2026-10-25.md.
export default defineConfig({
  test: {
    globalSetup: ['tests/support/vitest-global-teardown.ts'],
    include: ['tests/integration/**/*.test.ts'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
    testTimeout: remoteDb ? 240_000 : 20_000,
    hookTimeout: remoteDb ? 300_000 : 30_000,
    // Parallel workers saturate the SSH tunnel and starve per-suite
    // provisioning; two workers keep remote runs stable.
    maxWorkers: remoteDb ? 2 : undefined,
    coverage: {
      enabled: true,
      provider: 'v8',
      reporter: ['text', 'json-summary', 'html'],
      reportsDirectory: 'coverage-integration',
      include: ['apps/api/src/**/*.ts', 'packages/db/src/**/*.ts'],
      exclude: ['apps/api/src/*-cli.ts', '**/*.d.ts'],
      // Every threshold below is the measured PostgreSQL-only integration baseline
      // rounded down by 3-5 points so ordinary refactoring does not trip the gate
      // while regressions in security- and ledger-critical persistence paths fail.
      // Baseline and method: docs/audits/integration-coverage-baseline-2026-12-13.md
      thresholds: {
        lines: 75,
        branches: 60,
        functions: 75,
        statements: 70,
        'apps/api/src/auth-session.ts': { lines: 91, branches: 81, functions: 92, statements: 86 },
        'apps/api/src/ledger.ts': { lines: 88, branches: 84, functions: 89, statements: 87 },
      },
    },
  },
})
