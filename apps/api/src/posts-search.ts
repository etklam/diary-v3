import { and, eq, gt, isNotNull, ne, notInArray, or, sql } from 'drizzle-orm'
import type { SQLWrapper } from 'drizzle-orm'
import { postTranslations, posts } from '@diary/db'

export const SEARCH_STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'in',
  'is',
  'it',
  'of',
  'on',
  'or',
  'that',
  'the',
  'this',
  'to',
  'was',
  'with',
  'about',
])

export type SearchTerm = { query: string; phrase: boolean; words: SearchWord[] }
export type SearchGroup = { required: SearchTerm[]; optional: SearchTerm[]; excluded: SearchTerm[] }

export type SearchWord = { value: string; prefix: boolean }
export type SearchableFields = { title: SQLWrapper; excerpt: SQLWrapper }

export function normalizeSearchWordObjects(value: string, allowShortPrefix = false): SearchWord[] {
  return (value.normalize('NFKC').match(/[\p{Letter}\p{Number}]+\*?/gu) ?? []).flatMap(token => {
    const prefix = token.endsWith('*')
    const word = prefix ? token.slice(0, -1) : token
    const minimumLength = prefix && !allowShortPrefix ? 3 : 2
    if (Array.from(word).length < minimumLength || (!prefix && SEARCH_STOPWORDS.has(word.toLowerCase()))) return []
    const safe = word.replace(/[^\p{Letter}\p{Number}_]/gu, '')
    return safe ? [{ value: safe, prefix }] : []
  })
}

export function parsePublicSearch(input: string): SearchGroup {
  const groups: SearchGroup = { required: [], optional: [], excluded: [] }
  const add = (marker: string, value: string, phrase: boolean, allowShortPrefix = false) => {
    const wordObjects = normalizeSearchWordObjects(value, allowShortPrefix)
    if (wordObjects.length === 0) return
    const words = wordObjects.map(word => (word.prefix ? `${word.value}:*` : word.value))
    const term = { query: phrase ? words.join(' <-> ') : words.join(' | '), phrase, words: wordObjects }
    if (marker === '-') groups.excluded.push(term)
    else if (marker === '+') groups.required.push(term)
    else groups.optional.push(term)
  }
  const groupsRemoved = input
    .normalize('NFKC')
    .replace(/~[^\s]+/gu, ' ')
    .replace(/([+-])\(([^()]*)\)/gu, (_whole, marker: string, value: string) => {
      add(marker, value, false, true)
      return ' '
    })
  const matcher = /([+-]?)(?:"([^"]+)"|([^\s]+))/gu
  let match: RegExpExecArray | null
  while ((match = matcher.exec(groupsRemoved)) !== null) {
    const marker = match[1] ?? ''
    add(marker, match[2] ?? match[3] ?? '', Boolean(match[2]), true)
  }
  return groups
}

export function searchWords(term: SearchTerm): SearchWord[] {
  return term.words
}

export function containsHan(value: string): boolean {
  return /\p{Script=Han}/u.test(value)
}

export function textVector(column: SQLWrapper) {
  // One IMMUTABLE function owns the whole document transformation (unaccent +
  // stopword deletion) so the query expression and the GIN index are identical.
  return sql`diary_search_vector(coalesce(${column}, ''))`
}

/**
 * Query words already exclude stopwords in `normalizeSearchWordObjects`.
 * `ts_delete` has no tsquery overload, and removing it keeps the document
 * expression indexable.
 */
export function textQuery(value: string) {
  return sql`to_tsquery('simple', ${value})`
}

export function searchableExcerpt(fields: { access: SQLWrapper; excerptAuthored: SQLWrapper; excerpt: SQLWrapper }) {
  // Derived excerpts are body text. They stay out of guest search for MEMBER posts.
  return sql`case when ${fields.access} = 'PUBLIC' or (${fields.access} = 'MEMBER' and ${fields.excerptAuthored}) then coalesce(${fields.excerpt}, '') else '' end`
}

export function combinedTextVector(fields: SearchableFields) {
  return sql`diary_search_vector(coalesce(${fields.title}, '') || ' ' || coalesce(${fields.excerpt}, ''))`
}

export function substringMatch(column: SQLWrapper, value: string) {
  return sql`strpos(lower(unaccent(coalesce(${column}, ''))), lower(unaccent(${value}))) > 0`
}

export function cjkMatch(term: SearchTerm, fields: SearchableFields): ReturnType<typeof or> | null {
  const words = searchWords(term).filter(word => containsHan(word.value) && Array.from(word.value).length >= 2)
  if (words.length === 0) return null
  if (term.phrase) {
    if (words.length !== term.words.length) return null
    const phrase = words.map(word => word.value).join('')
    return or(substringMatch(fields.title, phrase), substringMatch(fields.excerpt, phrase))
  }
  return or(
    ...words.flatMap(word => [substringMatch(fields.title, word.value), substringMatch(fields.excerpt, word.value)]),
  )
}

export function matchesTerm(term: SearchTerm, fields: SearchableFields) {
  const tokenMatch = term.phrase
    ? or(
        sql`${textVector(fields.title)} @@ ${textQuery(term.query)}`,
        sql`${textVector(fields.excerpt)} @@ ${textQuery(term.query)}`,
      )
    : sql`${combinedTextVector(fields)} @@ ${textQuery(term.query)}`
  const substring = cjkMatch(term, fields)
  return substring ? or(tokenMatch, substring) : tokenMatch
}

export function fullText(query: string, fields: SearchableFields) {
  const parsed = parsePublicSearch(query)
  const clauses = []
  if (parsed.required.length > 0) clauses.push(and(...parsed.required.map(term => matchesTerm(term, fields))))
  else if (parsed.optional.length > 0) clauses.push(or(...parsed.optional.map(term => matchesTerm(term, fields))))
  else return sql`false`
  if (parsed.excluded.length > 0)
    clauses.push(sql`not (${or(...parsed.excluded.map(term => matchesTerm(term, fields)))})`)
  return and(...clauses)
}

export const sourceSearchFields: SearchableFields = {
  title: posts.title,
  excerpt: searchableExcerpt({ access: posts.access, excerptAuthored: posts.excerptAuthored, excerpt: posts.excerpt }),
}

export const translationSearchFields: SearchableFields = {
  title: postTranslations.publishedTitle,
  excerpt: searchableExcerpt({
    access: posts.access,
    excerptAuthored: posts.excerptAuthored,
    excerpt: postTranslations.publishedExcerpt,
  }),
}

export function currentTranslationWhere() {
  return and(
    eq(postTranslations.postId, posts.id),
    ne(postTranslations.locale, posts.sourceLocale),
    gt(postTranslations.publishedVersion, 0),
    isNotNull(postTranslations.publishedAt),
    notInArray(postTranslations.status, ['draft', 'stale', 'unpublished']),
    eq(postTranslations.publishedSourceRevision, posts.sourceRevision),
    eq(postTranslations.publishedSourceHash, posts.sourceHash),
  )
}

export function publicSearch(query: string) {
  return or(
    fullText(query, sourceSearchFields),
    sql`exists (select 1 from ${postTranslations} where ${currentTranslationWhere()} and ${fullText(query, translationSearchFields)})`,
  )
}
