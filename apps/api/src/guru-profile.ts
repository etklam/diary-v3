import type { gurus } from '@diary/db'

/** Shared Guru profile projection used by research and comparison responses. */
export function guruProfile(guru: typeof gurus.$inferSelect) {
  return {
    name: guru.name,
    managerName: guru.managerName,
    slug: guru.slug,
    description: guru.description,
    investmentPhilosophy: guru.investmentPhilosophy,
    styleTags: guru.styleTags,
    managerType: guru.managerType,
    website: guru.website,
    country: guru.country,
    imageUrl: guru.imageUrl,
    featured: guru.featured,
  }
}
