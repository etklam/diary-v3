import { describe, expect, it } from 'vitest'
import { parseAllDocuments } from 'yaml'
import { renderReleaseManifests } from '../../scripts/render-release-manifests'

const apiImage = `git.913555.xyz/etklam/diary-v3-api@sha256:${'a'.repeat(64)}`
const webImage = `git.913555.xyz/etklam/diary-v3-web@sha256:${'b'.repeat(64)}`

function documents(files: ReturnType<typeof renderReleaseManifests>) {
  return files.flatMap(file =>
    parseAllDocuments(file.contents).map(document => document.toJS() as Record<string, unknown>),
  )
}

function images(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(images)
  if (!value || typeof value !== 'object') return []
  const object = value as Record<string, unknown>
  return [
    ...(typeof object.image === 'string' ? [object.image] : []),
    ...Object.entries(object)
      .filter(([key]) => key !== 'image')
      .flatMap(([, child]) => images(child)),
  ]
}

describe('release manifest rendering', () => {
  it('allows a missing Redis URL while retaining auto mode in production and staging', () => {
    for (const target of ['production', 'staging'] as const) {
      const resources = documents(
        renderReleaseManifests({
          target,
          apiImage,
          webImage,
          ...(target === 'staging' ? { hostname: 'staging.example.invalid' } : {}),
        }),
      )
      const api = resources.find(
        resource => resource.kind === 'Deployment' && (resource.metadata as { name: string }).name === 'diary-v3-api',
      )
      const spec = api?.spec as { template: { spec: { containers: Array<{ name: string; env: unknown[] }> } } }
      const env = spec.template.spec.containers.find(container => container.name === 'api')?.env
      expect(env).toContainEqual({ name: 'RATE_LIMIT_BACKEND', value: 'auto' })
      expect(env).toContainEqual({
        name: 'REDIS_URL',
        valueFrom: { secretKeyRef: { name: 'diary-v3-app', key: 'REDIS_URL', optional: true } },
      })
    }
  })

  it('keeps production namespace and ingress while pinning application images', () => {
    const files = renderReleaseManifests({ target: 'production', apiImage, webImage })
    const resources = documents(files)
    const allImages = resources.flatMap(images)
    const webDeployment = resources.find(
      resource => resource.kind === 'Deployment' && (resource.metadata as { name: string }).name === 'diary-v3-web',
    )
    const webContainers =
      (
        webDeployment?.spec as
          | {
              template?: {
                spec?: { containers?: Array<{ name: string; env?: Array<{ name: string; value: string }> }> }
              }
            }
          | undefined
      )?.template?.spec?.containers ?? []
    const webContainer = webContainers.find(container => container.name === 'web')
    expect(
      resources
        .filter(resource => resource.kind === 'Namespace')
        .map(resource => (resource.metadata as { name: string }).name),
    ).toEqual(['diary-v3', 'diary-v3'])
    expect(allImages.filter(image => image === apiImage).length).toBeGreaterThan(0)
    expect(allImages).toContain(webImage)
    expect(webContainer?.env).toContainEqual({ name: 'API_ORIGIN', value: 'http://diary-v3-api:3101' })
    expect(resources.find(resource => resource.kind === 'CronJob')?.spec).not.toMatchObject({ suspend: true })
    expect(
      (resources.find(resource => resource.kind === 'Ingress')?.spec as { rules: Array<{ host: string }> }).rules.map(
        rule => rule.host,
      ),
    ).toEqual(['trade-basic.com', 'www.trade-basic.com'])
  })

  it('isolates staging namespace and hostname and pauses external market scheduling', () => {
    const hostname = 'staging.example.invalid'
    const resources = documents(renderReleaseManifests({ target: 'staging', apiImage, webImage, hostname }))
    expect(
      resources
        .filter(resource => resource.kind === 'Namespace')
        .map(resource => (resource.metadata as { name: string }).name),
    ).toEqual(['diary-v3-staging', 'diary-v3-staging'])
    expect(
      resources
        .filter(resource => resource.kind !== 'Namespace')
        .every(resource => (resource.metadata as { namespace: string }).namespace === 'diary-v3-staging'),
    ).toBe(true)
    expect(resources.find(resource => resource.kind === 'CronJob')?.spec).toMatchObject({ suspend: true })
    for (const ingress of resources.filter(resource => resource.kind === 'Ingress')) {
      const spec = ingress.spec as { rules: Array<{ host: string }>; tls: Array<{ hosts: string[] }> }
      expect(spec.rules.every(rule => rule.host === hostname)).toBe(true)
      expect(spec.tls.every(entry => entry.hosts.every(host => host === hostname))).toBe(true)
    }
    const applicationImages = resources
      .flatMap(images)
      .filter(image => image.startsWith('git.913555.xyz/etklam/diary-v3-'))
    expect(applicationImages.length).toBeGreaterThan(2)
    expect(new Set(applicationImages.filter(image => image.startsWith('git.913555.xyz/etklam/diary-v3-api@')))).toEqual(
      new Set([apiImage]),
    )
    expect(new Set(applicationImages.filter(image => image.startsWith('git.913555.xyz/etklam/diary-v3-web@')))).toEqual(
      new Set([webImage]),
    )
  })

  it('rejects a staging render that points at the production host or its www alias', () => {
    for (const hostname of ['trade-basic.com', 'www.trade-basic.com']) {
      expect(() => renderReleaseManifests({ target: 'staging', apiImage, webImage, hostname })).toThrow(
        'Staging must not use the production hostname',
      )
    }
  })

  it('covers the www alias in production certificates and drops it from staging', () => {
    const production = documents(renderReleaseManifests({ target: 'production', apiImage, webImage }))
    for (const ingress of production.filter(resource => resource.kind === 'Ingress')) {
      const spec = ingress.spec as { rules: Array<{ host: string }>; tls: Array<{ hosts: string[] }> }
      expect(spec.tls.every(entry => entry.hosts)).toBe(true)
      for (const entry of spec.tls) expect(entry.hosts).toEqual(['trade-basic.com', 'www.trade-basic.com'])
      expect(spec.rules.map(rule => rule.host)).toContain('www.trade-basic.com')
    }
    const staging = documents(
      renderReleaseManifests({ target: 'staging', apiImage, webImage, hostname: 'staging.example.invalid' }),
    )
    for (const ingress of staging.filter(resource => resource.kind === 'Ingress')) {
      const spec = ingress.spec as { rules: Array<{ host: string }> }
      // One hostname means one rule per path group; a rewritten alias would
      // duplicate the host.
      expect(spec.rules.map(rule => rule.host)).toEqual(['staging.example.invalid'])
    }
  })

  it('pins the application Ingress to the traefik class and edge middleware', () => {
    const resources = documents(renderReleaseManifests({ target: 'production', apiImage, webImage }))
    const ingresses = resources.filter(resource => resource.kind === 'Ingress')
    expect(ingresses.length).toBeGreaterThan(1)
    expect(
      ingresses.every(ingress => (ingress.spec as { ingressClassName?: string }).ingressClassName === 'traefik'),
    ).toBe(true)
    const application = ingresses.find(
      ingress => (ingress.metadata as { name: string }).name === 'diary-v3-web-app',
    ) as { metadata: { annotations: Record<string, string> } }
    expect(application.metadata.annotations['traefik.ingress.kubernetes.io/router.middlewares']).toContain(
      'diary-v3-diary-v3-rate-limit@kubernetescrd',
    )
    const apiIngress = ingresses.find(ingress => (ingress.metadata as { name: string }).name === 'diary-v3') as {
      metadata: { annotations?: Record<string, string> }
    }
    expect(apiIngress.metadata.annotations?.['traefik.ingress.kubernetes.io/router.middlewares']).toBeUndefined()
    expect(resources.filter(resource => resource.kind === 'Middleware')).toHaveLength(2)
  })

  it('rewrites Traefik middleware references into the staging namespace', () => {
    const resources = documents(
      renderReleaseManifests({ target: 'staging', apiImage, webImage, hostname: 'staging.example.invalid' }),
    )
    const application = resources.find(
      resource => resource.kind === 'Ingress' && (resource.metadata as { name: string }).name === 'diary-v3-web-app',
    ) as { metadata: { annotations: Record<string, string> } }
    expect(application.metadata.annotations['traefik.ingress.kubernetes.io/router.middlewares']).toBe(
      'diary-v3-staging-diary-v3-rate-limit@kubernetescrd,diary-v3-staging-diary-v3-inflight@kubernetescrd',
    )
    expect(
      resources
        .filter(resource => resource.kind === 'Middleware')
        .every(resource => (resource.metadata as { namespace: string }).namespace === 'diary-v3-staging'),
    ).toBe(true)
  })
})

it('renders the manual AI worker disabled, without a public port or generation schedule', () => {
  const files = renderReleaseManifests({ target: 'production', apiImage, webImage })
  const worker = files.find(file => file.fileName === '08-ai-worker.yaml')
  expect(worker).toBeDefined()
  const manifests = parseAllDocuments(worker!.contents).map(document => document.toJS())
  expect(manifests).toHaveLength(2)
  expect(manifests[0]).toMatchObject({
    kind: 'Deployment',
    spec: {
      replicas: 0,
      template: {
        spec: { containers: [{ name: 'ai-worker', image: apiImage, command: ['node', 'dist/api/ai-worker.js'] }] },
      },
    },
  })
  expect(manifests[0].spec.template.spec.containers[0]).not.toHaveProperty('ports')
  expect(worker!.contents).not.toContain('CronJob')
  expect(manifests[1]).toMatchObject({
    kind: 'NetworkPolicy',
    spec: { policyTypes: ['Egress'], podSelector: { matchLabels: { app: 'diary-v3-ai-worker' } } },
  })
  expect(manifests[1].spec.egress[2].to[0].ipBlock.except).toContain('169.254.0.0/16')
})

it('renders the manual Research Studio worker disabled with keyring secrets and isolated egress', () => {
  const files = renderReleaseManifests({ target: 'production', apiImage, webImage })
  const worker = files.find(file => file.fileName === '09-research-worker.yaml')
  expect(worker).toBeDefined()
  const manifests = parseAllDocuments(worker!.contents).map(document => document.toJS())
  expect(manifests).toHaveLength(2)
  expect(manifests[0]).toMatchObject({
    kind: 'Deployment',
    spec: {
      replicas: 0,
      strategy: { type: 'Recreate' },
      template: {
        spec: {
          containers: [{ name: 'research-worker', image: apiImage, command: ['node', 'dist/api/research-worker.js'] }],
        },
      },
    },
  })
  expect(manifests[0].spec.template.spec.containers[0]).not.toHaveProperty('ports')
  expect(manifests[0].spec.template.spec.containers[0].env).toEqual(
    expect.arrayContaining([
      { name: 'RESEARCH_WORKER_ID', value: 'diary-v3-research-worker' },
      { name: 'RESEARCH_WORKER_POLL_MS', value: '5000' },
    ]),
  )
  expect(worker!.contents).toContain('key: AI_ENCRYPTION_KEYS')
  expect(worker!.contents).toContain('key: AI_ENCRYPTION_ACTIVE_KEY')
  expect(worker!.contents).not.toContain('CronJob')
  expect(manifests[1]).toMatchObject({
    kind: 'NetworkPolicy',
    spec: { policyTypes: ['Egress'], podSelector: { matchLabels: { app: 'diary-v3-research-worker' } } },
  })
  expect(manifests[1].spec.egress[2].to[0].ipBlock.except).toContain('169.254.0.0/16')
})

it('renders the always-on account mail worker with optional keys and restricted SMTP egress', () => {
  const files = renderReleaseManifests({ target: 'production', apiImage, webImage })
  const worker = files.find(file => file.fileName === '11-mail-worker.yaml')
  expect(worker).toBeDefined()
  const manifests = parseAllDocuments(worker!.contents).map(document => document.toJS())
  expect(manifests).toHaveLength(2)
  expect(manifests[0]).toMatchObject({
    kind: 'Deployment',
    spec: {
      replicas: 1,
      template: {
        spec: { containers: [{ name: 'mail-worker', image: apiImage, command: ['node', 'dist/api/mail-worker.js'] }] },
      },
    },
  })
  expect(manifests[0].spec.template.spec.containers[0]).not.toHaveProperty('ports')
  expect(worker!.contents).toContain('key: SMTP_ENCRYPTION_KEYS')
  expect(worker!.contents).toContain('key: SMTP_ENCRYPTION_ACTIVE_KEY')
  expect(worker!.contents).toContain('port: 465')
  expect(worker!.contents).toContain('port: 587')
  expect(worker!.contents).toContain('port: 2525')
  expect(worker!.contents).not.toContain('CronJob')
  expect(manifests[1]).toMatchObject({
    kind: 'NetworkPolicy',
    spec: { policyTypes: ['Egress'], podSelector: { matchLabels: { app: 'diary-v3-mail-worker' } } },
  })
  expect(manifests[1].spec.egress[2].to[0].ipBlock.except).toContain('169.254.0.0/16')
})

it('renders the daily PostgreSQL logical backup with retention and optional off-cluster upload', () => {
  const files = renderReleaseManifests({ target: 'production', apiImage, webImage })
  const backup = files.find(file => file.fileName === '12-postgres-backup-cron.yaml')
  expect(backup).toBeDefined()
  const manifests = parseAllDocuments(backup!.contents).map(document => document.toJS())
  expect(manifests.map(manifest => manifest.kind)).toEqual(['PersistentVolumeClaim', 'CronJob', 'NetworkPolicy'])
  const cron = manifests[1]
  expect(cron.spec).toMatchObject({
    schedule: '15 19 * * *',
    timeZone: 'Etc/UTC',
    concurrencyPolicy: 'Forbid',
  })
  expect(cron.spec.jobTemplate.spec.template.spec.initContainers[0].command).toEqual(['/bin/sh', '-ec'])
  expect(backup!.contents).toContain('pg_dump --format=custom --no-owner --no-privileges')
  expect(backup!.contents).toContain('pg_restore --list')
  expect(backup!.contents).toContain('key: DATABASE_URL')
  expect(backup!.contents).toContain('name: diary-v3-backup')
  expect(backup!.contents).toContain('--sse AES256')
  expect(manifests[2]).toMatchObject({
    kind: 'NetworkPolicy',
    spec: { policyTypes: ['Egress'], podSelector: { matchLabels: { app: 'diary-v3-postgres-backup' } } },
  })
})

it('suspends the backup schedule in staging', () => {
  const resources = documents(
    renderReleaseManifests({ target: 'staging', apiImage, webImage, hostname: 'staging.example.invalid' }),
  )
  const backup = resources.find(
    resource =>
      resource.kind === 'CronJob' && (resource.metadata as { name: string }).name === 'diary-v3-postgres-backup',
  )
  expect(backup?.spec).toMatchObject({ suspend: true })
})

it('hardens application workloads and restricts namespace ingress', () => {
  const resources = documents(renderReleaseManifests({ target: 'production', apiImage, webImage }))
  for (const name of ['diary-v3-api', 'diary-v3-web', 'diary-v3-postgres']) {
    const deployment = resources.find(
      resource => resource.kind === 'Deployment' && (resource.metadata as { name: string }).name === name,
    ) as
      | {
          spec: {
            template: {
              spec: {
                automountServiceAccountToken?: boolean
                securityContext?: { runAsNonRoot?: boolean; seccompProfile?: { type?: string } }
                containers: Array<{ securityContext?: { allowPrivilegeEscalation?: boolean } }>
              }
            }
          }
        }
      | undefined
    expect(deployment, name).toBeDefined()
    const pod = deployment!.spec.template.spec
    expect(pod.automountServiceAccountToken).toBe(false)
    expect(pod.securityContext?.runAsNonRoot).toBe(true)
    expect(pod.securityContext?.seccompProfile?.type).toBe('RuntimeDefault')
    expect(pod.containers[0]!.securityContext?.allowPrivilegeEscalation).toBe(false)
  }
  const policies = resources
    .filter(resource => resource.kind === 'NetworkPolicy')
    .map(resource => (resource.metadata as { name: string }).name)
  expect(policies).toEqual(
    expect.arrayContaining([
      'diary-v3-api-ingress',
      'diary-v3-web-ingress',
      'diary-v3-postgres-ingress',
      'diary-v3-postgres-backup-egress',
    ]),
  )
})
