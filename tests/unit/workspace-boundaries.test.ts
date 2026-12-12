import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { dirname, join, relative, resolve, sep } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

/**
 * Architectural boundaries for the workspace graph, enforced from source
 * instead of from convention:
 *
 * - each workspace may import only the peers its DAG edge allows,
 * - every bare import must be declared by the importing workspace, so a
 *   package can never ride on a sibling's transitive dependencies,
 * - no file may escape its workspace with a relative path,
 * - the value/type import graph stays acyclic.
 *
 * These rules mirror the path-scoped ESLint restrictions but run over the
 * whole graph, which also catches imports ESLint cannot see across packages.
 */

const repositoryRoot = process.cwd()

interface Manifest {
  name: string
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  exports?: Record<string, string> | string
}

interface Workspace {
  directory: string
  name: string
  dependencies: Set<string>
  devDependencies: Set<string>
  exports: Record<string, string>
}

const workspaceDirectories = [
  'apps/api',
  'apps/web',
  'packages/api-client',
  'packages/contracts',
  'packages/db',
  'packages/domain',
]

/** Allowed import edges between the packages, independent of declaration order. */
const allowedWorkspaceEdges: Record<string, readonly string[]> = {
  '@diary/web': ['@diary/api-client', '@diary/contracts', '@diary/domain'],
  '@diary/api': ['@diary/contracts', '@diary/db', '@diary/domain'],
  '@diary/domain': ['@diary/contracts'],
  '@diary/api-client': ['@diary/contracts'],
  '@diary/contracts': [],
  '@diary/db': [],
}

const nodeBuiltins = new Set(builtinModules.flatMap(name => [name, name.replace(/^node:/, '')]))

const ignoredDirectories = new Set(['node_modules', 'build', '.react-router', 'dist'])

function readManifest(directory: string): Manifest {
  return JSON.parse(readFileSync(resolve(repositoryRoot, directory, 'package.json'), 'utf8')) as Manifest
}

const workspaces: Workspace[] = workspaceDirectories.map(directory => {
  const manifest = readManifest(directory)
  return {
    directory,
    name: manifest.name,
    dependencies: new Set(Object.keys(manifest.dependencies ?? {})),
    devDependencies: new Set(Object.keys(manifest.devDependencies ?? {})),
    exports: typeof manifest.exports === 'string' ? { '.': manifest.exports } : (manifest.exports ?? {}),
  }
})

const workspaceByName = new Map(workspaces.map(workspace => [workspace.name, workspace]))

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap(entry => {
    if (ignoredDirectories.has(entry)) return []
    const child = join(directory, entry)
    return statSync(child).isDirectory()
      ? sourceFiles(child)
      : child.endsWith('.ts') || child.endsWith('.tsx')
        ? [child]
        : []
  })
}

const sourceFileList = workspaceDirectories.flatMap(directory => sourceFiles(resolve(repositoryRoot, directory)))
const sourceFileSet = new Set(sourceFileList)

function importsOf(file: string): string[] {
  const parsed = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const specifiers: string[] = []
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text)
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1 &&
      ts.isStringLiteralLike(node.arguments[0]!)
    ) {
      specifiers.push(node.arguments[0]!.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(parsed)
  return specifiers
}

function packageNameOf(specifier: string): string {
  const parts = specifier.split('/')
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : (parts[0] ?? specifier)
}

function owningWorkspace(file: string): Workspace {
  const path = relative(repositoryRoot, file)
  const workspace = workspaces.find(item => path === item.directory || path.startsWith(`${item.directory}${sep}`))
  if (workspace === undefined) throw new Error(`No workspace owns ${path}`)
  return workspace
}

/** Resolve a workspace export subpath to its TypeScript source file. */
function resolveWorkspaceImport(specifier: string): string | null {
  const workspace = workspaceByName.get(packageNameOf(specifier))
  if (workspace === undefined) return null
  const subpath = specifier === workspace.name ? '.' : `.${specifier.slice(workspace.name.length)}`
  const target = workspace.exports[subpath]
  return target === undefined ? null : resolve(repositoryRoot, workspace.directory, target)
}

/** Resolve a relative import to the TypeScript file it names, if any. */
function resolveRelativeImport(file: string, specifier: string): string | null {
  const base = resolve(dirname(file), specifier)
  const withoutExtension = base.replace(/\.js$/, '')
  const candidates = [
    base,
    `${withoutExtension}.ts`,
    `${withoutExtension}.tsx`,
    `${withoutExtension}.d.ts`,
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ]
  return candidates.find(candidate => existsSync(candidate) && statSync(candidate).isFile()) ?? null
}

function isInside(path: string, root: string): boolean {
  const fromRoot = relative(root, path)
  return fromRoot === '' || (!fromRoot.startsWith(`..${sep}`) && fromRoot !== '..')
}

describe('workspace boundaries', () => {
  it('follows the import DAG and declares every bare dependency', () => {
    const violations: string[] = []
    for (const file of sourceFileList) {
      const owner = owningWorkspace(file)
      const relativeFile = relative(repositoryRoot, file)
      const declared = new Set([...owner.dependencies, ...owner.devDependencies])
      for (const specifier of importsOf(file)) {
        if (specifier.startsWith('.') || specifier.startsWith('/')) {
          const target = resolve(dirname(file), specifier)
          if (!isInside(target, resolve(repositoryRoot, owner.directory))) {
            violations.push(`${relativeFile}: relative workspace escape "${specifier}"`)
          }
          continue
        }
        if (specifier.startsWith('node:') || nodeBuiltins.has(specifier)) continue
        const packageName = packageNameOf(specifier)
        if (workspaceByName.has(packageName)) {
          const allowed = allowedWorkspaceEdges[owner.name] ?? []
          if (!allowed.includes(packageName)) {
            violations.push(`${relativeFile}: ${owner.name} may not import ${packageName}`)
          } else if (!owner.dependencies.has(packageName)) {
            violations.push(`${relativeFile}: undeclared workspace dependency ${packageName}`)
          }
          continue
        }
        if (!declared.has(packageName)) {
          violations.push(`${relativeFile}: undeclared dependency "${packageName}"`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('contains no file-level import cycles', () => {
    const edges = new Map<string, string[]>()
    for (const file of sourceFileList) {
      const targets = new Set<string>()
      for (const specifier of importsOf(file)) {
        const target = specifier.startsWith('.')
          ? resolveRelativeImport(file, specifier)
          : specifier.startsWith('@diary/')
            ? resolveWorkspaceImport(specifier)
            : null
        if (target !== null && sourceFileSet.has(target)) targets.add(target)
      }
      edges.set(file, [...targets])
    }

    const cycles = stronglyConnectedComponents(sourceFileList, edges).flatMap(component => {
      const internal =
        component.length > 1 || (component.length === 1 && (edges.get(component[0]!) ?? []).includes(component[0]!))
      return internal ? [component.map(file => relative(repositoryRoot, file)).sort()] : []
    })
    expect(cycles).toEqual([])
  })
})

/** Tarjan's strongly connected components over the import graph. */
function stronglyConnectedComponents(nodes: readonly string[], edges: Map<string, string[]>): string[][] {
  let index = 0
  const indices = new Map<string, number>()
  const lowLinks = new Map<string, number>()
  const stack: string[] = []
  const onStack = new Set<string>()
  const components: string[][] = []

  const connect = (node: string): void => {
    indices.set(node, index)
    lowLinks.set(node, index)
    index += 1
    stack.push(node)
    onStack.add(node)
    for (const next of edges.get(node) ?? []) {
      if (!indices.has(next)) {
        connect(next)
        lowLinks.set(node, Math.min(lowLinks.get(node)!, lowLinks.get(next)!))
      } else if (onStack.has(next)) {
        lowLinks.set(node, Math.min(lowLinks.get(node)!, indices.get(next)!))
      }
    }
    if (lowLinks.get(node) === indices.get(node)) {
      const component: string[] = []
      let member: string | undefined
      do {
        member = stack.pop()
        if (member !== undefined) {
          onStack.delete(member)
          component.push(member)
        }
      } while (member !== undefined && member !== node)
      components.push(component)
    }
  }

  for (const node of nodes) if (!indices.has(node)) connect(node)
  return components
}
