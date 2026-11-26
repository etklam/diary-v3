import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const appDirectory = fileURLToPath(new URL('../../apps/web/app/', import.meta.url))

function collectCssFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return collectCssFiles(path)
    return entry.isFile() && entry.name.endsWith('.css') ? [path] : []
  })
}

/** Comments may mention example properties; only real declarations and uses count. */
function stripComments(css: string) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

/** A declaration starts a statement, so it follows `{` or `;` (or the file start). */
function declaredProperties(css: string) {
  return new Set(
    Array.from(stripComments(css).matchAll(/(?:^|[;{])\s*(--[A-Za-z0-9_-]+)\s*:/gm), match => match[1] as string),
  )
}

/** `var(--token, fallback)` yields `--token`; nested fallbacks contribute their own tokens. */
function referencedProperties(css: string) {
  return Array.from(stripComments(css).matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g), match => match[1] as string)
}

describe('CSS custom property integrity', () => {
  it('extracts only the property name from fallback syntax', () => {
    expect(referencedProperties('color: var(--text, var(--fallback));')).toEqual(['--text', '--fallback'])
  })

  it('ignores commented-out declarations and uses', () => {
    expect(declaredProperties('/* --ghost: 1; */ :root { --real: 2; }')).toEqual(new Set(['--real']))
    expect(referencedProperties('/* color: var(--ghost); */ color: var(--real);')).toEqual(['--real'])
  })

  it('declares every custom property referenced by the web app stylesheets', () => {
    const files = collectCssFiles(appDirectory)
    expect(files.length).toBeGreaterThan(0)

    const declared = new Set<string>()
    const references = new Map<string, string[]>()

    for (const file of files) {
      const css = readFileSync(file, 'utf8')
      const path = relative(appDirectory, file)
      for (const property of declaredProperties(css)) declared.add(property)
      for (const match of stripComments(css).matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)) {
        const property = match[1] as string
        const line = css.slice(0, match.index).split('\n').length
        const locations = references.get(property) ?? []
        locations.push(`${path}:${line}`)
        references.set(property, locations)
      }
    }

    // Guard the scan itself: an empty or broken walk must not pass silently.
    expect(declared.size).toBeGreaterThan(0)
    expect(references.size).toBeGreaterThan(0)

    const undefinedProperties = Array.from(references)
      .filter(([property]) => !declared.has(property))
      .map(([property, locations]) => `${property} (${locations.join(', ')})`)

    expect(undefinedProperties, 'Referenced CSS custom properties must be declared in tokens.css').toEqual([])
  })
})
