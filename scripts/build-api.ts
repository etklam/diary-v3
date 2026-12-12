import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'

interface WorkspaceManifest {
  dependencies?: Record<string, string>
}

async function readManifest(path: string): Promise<WorkspaceManifest> {
  return JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8')) as WorkspaceManifest
}

const workspaceManifests = await Promise.all(
  [
    '../apps/api/package.json',
    '../packages/db/package.json',
    '../packages/contracts/package.json',
    '../packages/domain/package.json',
  ].map(readManifest),
)
// Third-party packages stay external so the production image resolves them from
// node_modules; @diary/* workspaces are bundled because the image ships compiled
// output only and never their TypeScript sources.
const external = [...new Set(workspaceManifests.flatMap(manifest => Object.keys(manifest.dependencies ?? {})))]
  .filter(name => !name.startsWith('@diary/'))
  .sort()

const buildOptions = {
  bundle: true,
  platform: 'node' as const,
  target: 'node24',
  format: 'esm' as const,
  external,
  splitting: true,
  sourcemap: true,
}
await build({
  entryPoints: {
    server: 'apps/api/src/server.ts',
    'ai-worker': 'apps/api/src/ai-report-worker-cli.ts',
    'research-worker': 'apps/api/src/research-worker-cli.ts',
    'article-translation-worker': 'apps/api/src/article-translation-worker-cli.ts',
    'guru-13f-worker': 'apps/api/src/guru-13f-worker-cli.ts',
    'guru-analysis-worker': 'apps/api/src/guru-analysis-worker-cli.ts',
    'mail-worker': 'apps/api/src/account-email-worker-cli.ts',
    'research-retention': 'scripts/research-retention.ts',
    rotation: 'apps/api/src/rotation-cli.ts',
    'market-state': 'apps/api/src/market-state-cli.ts',
    migrate: 'scripts/migrate.ts',
    'seed-system': 'scripts/seed-system.ts',
  },
  outdir: 'dist/api',
  ...buildOptions,
})
