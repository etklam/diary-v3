import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { stringify } from 'yaml'
import { productionManifestFiles, validateProductionManifests } from '../../scripts/validate-production-manifests'

// The API/Web image ends with `USER node`. With runAsNonRoot set and no numeric
// runAsUser, the kubelet cannot prove the named user is non-root and refuses to
// create the container, leaving jobs to spin until activeDeadlineSeconds.

function manifest(document: unknown): string {
  const file = join(mkdtempSync(join(tmpdir(), 'diary-nonroot-guard-')), 'job.yaml')
  writeFileSync(file, stringify(document))
  return file
}

function job(
  podSecurityContext?: Record<string, unknown>,
  containerSecurityContext?: Record<string, unknown>,
  initContainerSecurityContext?: Record<string, unknown>,
): string {
  const podSpec: Record<string, unknown> = {
    containers: [
      {
        name: 'migrate',
        image: 'example.invalid/diary-v3-api:placeholder',
        ...(containerSecurityContext ? { securityContext: containerSecurityContext } : {}),
      },
    ],
  }
  if (podSecurityContext) podSpec.securityContext = podSecurityContext
  if (initContainerSecurityContext)
    podSpec.initContainers = [
      {
        name: 'prepare',
        image: 'example.invalid/diary-v3-api:placeholder',
        securityContext: initContainerSecurityContext,
      },
    ]
  return manifest({
    apiVersion: 'batch/v1',
    kind: 'Job',
    metadata: { name: 'diary-v3-migrate', namespace: 'diary-v3' },
    spec: { template: { spec: podSpec } },
  })
}

const missingUser = /sets runAsNonRoot: true but has no numeric runAsUser/

describe('non-root user guard', () => {
  it('accepts the committed production manifests', () => {
    expect(() => validateProductionManifests(productionManifestFiles)).not.toThrow()
  })

  it('rejects a pod-level runAsNonRoot without a numeric runAsUser', () => {
    const file = job({ runAsNonRoot: true, seccompProfile: { type: 'RuntimeDefault' } })
    expect(() => validateProductionManifests([file])).toThrow(missingUser)
  })

  it('rejects a container-level runAsNonRoot without a numeric runAsUser', () => {
    const file = job(undefined, { runAsNonRoot: true })
    expect(() => validateProductionManifests([file])).toThrow(missingUser)
  })

  it('rejects a named image user, which the kubelet cannot verify', () => {
    const file = job({ runAsNonRoot: true, runAsUser: 'node' })
    expect(() => validateProductionManifests([file])).toThrow(missingUser)
  })

  it('checks init containers as well as app containers', () => {
    const file = job({ runAsNonRoot: true }, { runAsUser: 1000 }, { runAsNonRoot: true })
    expect(() => validateProductionManifests([file])).toThrow(/container "prepare"/)
  })

  it('accepts a numeric user at pod level', () => {
    const file = job({ runAsNonRoot: true, runAsUser: 1000, runAsGroup: 1000 })
    expect(() => validateProductionManifests([file])).not.toThrow()
  })

  it('accepts a numeric per-container user under a pod-level runAsNonRoot', () => {
    // Mirrors 02-api/03-web: runAsNonRoot at pod level, numeric user per container.
    const file = job({ runAsNonRoot: true }, { runAsUser: 1000, runAsGroup: 1000 })
    expect(() => validateProductionManifests([file])).not.toThrow()
  })
})
