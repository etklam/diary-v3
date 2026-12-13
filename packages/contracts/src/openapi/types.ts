import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi'
import type { z } from 'zod'
import type { registerComponents } from './components.js'

export type Components = ReturnType<typeof registerComponents>
export type OpenApiContext = {
  registry: OpenAPIRegistry
  components: Components
  errorSchema: z.ZodType
}
