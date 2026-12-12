/**
 * Shared enum values.
 *
 * An enum defined in a table's own module and imported by another creates a
 * module cycle: `diary.ts` imported `review.ts` for `thesisReviewOutcome`,
 * while `review.ts` imported `company.ts`, which imported `diary.ts`. When the
 * cycle was entered through `review.ts`, `diary.ts` evaluated before the enum
 * binding was initialised and failed. Leaf modules avoid that ordering.
 */

import { pgEnum } from 'drizzle-orm/pg-core'

export const thesisReviewOutcome = pgEnum('thesis_review_outcome', ['INTACT', 'PARTIAL', 'INVALIDATED', 'UNCLEAR'])
