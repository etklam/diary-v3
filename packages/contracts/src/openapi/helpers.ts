import type { z } from 'zod'

export const json = (schema: z.ZodType, description: string) => ({
  description,
  content: { 'application/json': { schema } },
})

// Request bodies are required unless a handler explicitly accepts no body;
// omitting `required` makes every generated client body optional.
export const jsonBody = (schema: z.ZodType, description: string) => ({
  required: true,
  description,
  content: { 'application/json': { schema } },
})

export const errorResponses = (statuses: number[], errorSchema: z.ZodType) =>
  Object.fromEntries(statuses.map(status => [status, json(errorSchema, `HTTP ${status} error`)]))
