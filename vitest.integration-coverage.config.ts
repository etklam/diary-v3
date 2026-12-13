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
    include: ['tests/integration/**/*.test.ts'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
    testTimeout: remoteDb ? 240_000 : 20_000,
    hookTimeout: remoteDb ? 300_000 : 30_000,
    // Parallel workers saturate the SSH tunnel and starve per-suite
    // provisioning; two workers keep remote runs stable.
    maxWorkers: remoteDb ? 2 : undefined,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'html'],
      reportsDirectory: 'coverage-integration',
      include: ['apps/api/src/**/*.ts', 'packages/db/src/**/*.ts'],
      exclude: ['apps/api/src/*-cli.ts', '**/*.d.ts'],
      // No thresholds yet. The first green run on the CI runner is the
      // baseline; set floors from that measurement rather than guessing.
      thresholds: {},
    },
  },
})
