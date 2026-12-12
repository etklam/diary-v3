import js from '@eslint/js'
import ts from 'typescript-eslint'

const workspaceEscape = {
  group: ['../**/packages/**', '../**/apps/**'],
  message: 'Import another workspace through its @diary/* package export, never a relative path.',
}

const withSubpaths = names => names.flatMap(name => [name, `${name}/*`])

/** Shared web restrictions; the non-server variant adds the `node:*` ban. */
const webPatterns = [
  {
    group: withSubpaths(['@diary/db', '@diary/api']),
    message: 'The web app reads data through the API and must not import server workspaces.',
  },
  {
    group: withSubpaths(['drizzle-orm', 'pg', 'hono', '@hono']),
    message: 'Database and Hono server packages are not available to the web app.',
  },
  workspaceEscape,
]

const apiPatterns = [
  {
    group: withSubpaths(['@diary/web', 'react', 'react-dom', 'react-router']),
    message: 'The API must not depend on the web app or its React runtime.',
  },
  workspaceEscape,
]

const contractsPatterns = [
  {
    group: withSubpaths(['@diary/domain', '@diary/api-client', '@diary/db', '@diary/api', '@diary/web']),
    message: 'Contracts are the leaf of the workspace graph and cannot import other workspaces.',
  },
  workspaceEscape,
]

const domainPatterns = [
  {
    group: withSubpaths(['@diary/api-client', '@diary/db', '@diary/api', '@diary/web']),
    message: 'Domain rules may depend on contracts only.',
  },
  workspaceEscape,
]

const apiClientPatterns = [
  {
    group: withSubpaths(['@diary/domain', '@diary/db', '@diary/api', '@diary/web']),
    message: 'The API client may depend on contracts only.',
  },
  workspaceEscape,
]

const dbPatterns = [
  {
    group: withSubpaths(['@diary/domain', '@diary/contracts', '@diary/api-client', '@diary/api', '@diary/web']),
    message: 'The database package is a leaf: it receives domain callbacks by injection instead of importing them.',
  },
  workspaceEscape,
]

export default ts.config(
  {
    ignores: [
      'node_modules/**',
      '**/build/**',
      '**/.react-router/**',
      'dist/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'packages/api-client/src/generated.ts',
      'docs/parity/**',
      '.scratch/**',
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] },
  },
  {
    files: ['apps/web/**/*.ts', 'apps/web/**/*.tsx'],
    rules: { 'no-restricted-imports': ['error', { patterns: webPatterns }] },
  },
  {
    files: ['apps/web/**/*.ts', 'apps/web/**/*.tsx'],
    ignores: [
      'apps/web/**/*.server.ts',
      'apps/web/**/*.server.tsx',
      'apps/web/app/entry.server.tsx',
      'apps/web/proxy.ts',
      'apps/web/vite.config.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...webPatterns,
            { group: ['node:*'], message: 'Node built-ins are only allowed in server modules.' },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/api/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: apiPatterns }] },
  },
  {
    files: ['packages/contracts/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: contractsPatterns }] },
  },
  {
    files: ['packages/domain/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: domainPatterns }] },
  },
  {
    files: ['packages/api-client/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: apiClientPatterns }] },
  },
  {
    files: ['packages/db/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: dbPatterns }] },
  },
  {
    files: ['apps/web/public/sw.js', 'apps/web/public/sw-update-v2.js'],
    languageOptions: {
      globals: {
        self: 'readonly',
        caches: 'readonly',
        clients: 'readonly',
        URL: 'readonly',
        fetch: 'readonly',
        Request: 'readonly',
        Response: 'readonly',
      },
    },
  },
)
