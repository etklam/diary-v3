import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi'
import { registerComponents } from './components.js'
import { registerAccountOpenApi } from './account.js'
import { registerAdminAiOpenApi } from './ai.js'
import { registerAuthOpenApi } from './auth.js'
import { registerDiaryOpenApi } from './diary.js'
import { registerGurusOpenApi } from './gurus.js'
import { registerInstitutionalOpenApi } from './institutional.js'
import { registerMarketOpenApi } from './market.js'
import { registerPortfolioOpenApi } from './portfolio.js'
import { registerPublishingOpenApi } from './publishing.js'
import { registerAiOpenApi } from '../ai-openapi.js'
import { registerResearchOpenApi } from '../research-openapi.js'

/**
 * `zod-to-openapi` renders a nullable registered schema as
 * `allOf: [{ $ref }, { type: ['string', 'null'] }]`. OpenAPI 3.1 clients
 * generally read that as an intersection, which drops the `null` arm instead of
 * widening it. Rewriting the exact ref-plus-null pair to `anyOf` keeps the
 * generated TypeScript honest without changing the validation contract.
 */
function normalizeNullableRefs(node: unknown) {
  if (Array.isArray(node)) {
    for (const item of node) normalizeNullableRefs(item)
    return
  }
  if (typeof node !== 'object' || node === null) return
  const record = node as Record<string, unknown>
  const parts = record.allOf
  if (Array.isArray(parts) && parts.length === 2) {
    const refPart = parts.find(part => isRefObject(part))
    const nullPart = parts.find(part => isNullTypeObject(part))
    if (refPart !== undefined && nullPart !== undefined) {
      delete record.allOf
      record.anyOf = [refPart, { type: 'null' }]
    }
  }
  for (const value of Object.values(record)) normalizeNullableRefs(value)
}

function isRefObject(value: unknown): boolean {
  return typeof value === 'object' && value !== null && typeof (value as Record<string, unknown>).$ref === 'string'
}

function isNullTypeObject(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  const type = (value as Record<string, unknown>).type
  return Array.isArray(type) && type.length === 2 && type.includes('null')
}

export function createOpenApiDocument() {
  const registry = new OpenAPIRegistry()
  const components = registerComponents(registry)
  const context = { registry, components, errorSchema: components.ApiErrorResponse }
  registerAuthOpenApi(context)
  registerAccountOpenApi(context)
  registerDiaryOpenApi(context)
  registerPortfolioOpenApi(context)
  registerMarketOpenApi(context)
  registerGurusOpenApi(context)
  registerInstitutionalOpenApi(context)
  registerPublishingOpenApi(context)
  registerAdminAiOpenApi(context)
  registerAiOpenApi(registry, context.errorSchema)
  registerResearchOpenApi(registry, context.errorSchema)

  const document = new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: { title: 'Diary API', version: '0.1.0' },
    servers: [{ url: '/' }],
  })
  normalizeNullableRefs(document)
  return document
}
