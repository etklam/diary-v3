import { defineConfig } from 'vitest/config'

// Integration coverage is measured separately because this suite needs a real
// PostgreSQL instance. The report is the prerequisite for floors on modules
// that are structurally invisible to the unit-only coverage gate, notably
// `apps/api/src/auth-session.ts` and `apps/api/src/ledger.ts`.
// Baseline method: docs/audits/coverage-baseline-2026-10-25.md.
export default defineConfig({
  test: {
    include: ['tests/integration/**/*.test.ts'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
    testTimeout: 20_000,
    hookTimeout: 30_000,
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
