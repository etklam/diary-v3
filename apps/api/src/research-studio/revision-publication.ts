import { and, eq } from 'drizzle-orm'
import {
  researchDraftSchema,
  researchHandoffRequestSchema,
  type ResearchHandoffRequest,
  type ResearchRevisionRequest,
} from '@diary/contracts'
import type { Database } from '@diary/db'
import {
  posts,
  researchArticleLinks,
  researchEvidenceSnapshots,
  researchInstrumentProfiles,
  researchMethodProfiles,
  researchRevisions,
  researchRuns,
  users,
} from '@diary/db'
import { lockResearchMutation, researchPublicationFreshnessIssue } from './publication.js'
import { researchQaApprovalIssue } from './qa.js'
import { fail } from './errors.js'
import type { ResearchStudioServiceContext } from './service-context.js'
import {
  evidenceFromRows,
  exactQa,
  instrumentFromRow,
  jsonObject,
  methodFromRow,
  prepareReviewedQa,
  revisionView,
  sha256,
  stableJson,
  titleHash,
  validateDraftReferences,
} from './service-helpers.js'
import { sourceRecordsAreVerifiedAllowed } from './source-policy.js'

export async function reviewContext(
  this: ResearchStudioServiceContext,
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
  actorId: bigint,
  runId: bigint,
  expectedVersion: number,
) {
  await lockResearchMutation(tx)
  const [actor] = await tx.select({ role: users.role }).from(users).where(eq(users.id, actorId)).limit(1)
  if (actor?.role !== 'ADMIN') fail(403, 'AUTH_FORBIDDEN', 'Admin access required')
  const [run] = await tx.select().from(researchRuns).where(eq(researchRuns.id, runId)).for('update')
  if (!run) fail(404, 'RESEARCH_NOT_FOUND', 'Research run not found')
  if (run.version !== expectedVersion) fail(409, 'RESEARCH_REVISION_CONFLICT', 'Research run changed; reload and retry')
  if (run.executionStatus !== 'DRAFT_READY')
    fail(409, 'RESEARCH_ARTICLE_NOT_APPROVED', 'A completed research draft is required')
  const [method] = await tx
    .select()
    .from(researchMethodProfiles)
    .where(eq(researchMethodProfiles.id, run.methodProfileId))
  const [instrument] = await tx
    .select()
    .from(researchInstrumentProfiles)
    .where(eq(researchInstrumentProfiles.id, run.instrumentProfileId))
  const [snapshot] = await tx
    .select()
    .from(researchEvidenceSnapshots)
    .where(
      and(
        eq(researchEvidenceSnapshots.runId, runId),
        eq(researchEvidenceSnapshots.contentHash, run.evidenceHash ?? ''),
      ),
    )
  if (!method || !instrument || !snapshot)
    fail(409, 'RESEARCH_EVIDENCE_INVALID', 'Immutable research provenance is incomplete')
  const evidence = evidenceFromRows(snapshot, methodFromRow(method), instrumentFromRow(instrument))
  return { run, method, instrument, snapshot, evidence }
}

export async function createRevision(
  this: ResearchStudioServiceContext,
  actorId: bigint,
  runId: bigint,
  input: ResearchRevisionRequest,
) {
  const row = await this.db.transaction(async tx => {
    const { run, evidence } = await this.reviewContext(tx, actorId, runId, input.expectedVersion)
    if (input.expectedRevision !== undefined && input.expectedRevision !== run.currentRevision)
      fail(409, 'RESEARCH_REVISION_CONFLICT', 'Research revision changed; reload and retry')
    const draft = researchDraftSchema.safeParse(input.structured)
    if (!draft.success) fail(400, 'SYS_VALIDATION_ERROR', 'Revision structured content must match research-draft-v1')
    validateDraftReferences(draft.data, evidence)
    const submittedQa = prepareReviewedQa({
      submitted: exactQa(input.qa),
      baseline: exactQa(evidence.qa),
      actorId,
      now: this.now(),
    })
    const nextRevision = run.currentRevision + 1
    const [revision] = await tx
      .insert(researchRevisions)
      .values({
        runId,
        revision: nextRevision,
        parentRevision: run.currentRevision || null,
        titleHash: titleHash(draft.data.title),
        structuredJson: stableJson({ ...draft.data, qa: submittedQa }),
        content: input.content,
        bodyHash: sha256(input.content),
        qaStatus: submittedQa.some(gate => gate.status === 'FAIL')
          ? 'FAIL'
          : submittedQa.every(gate => gate.status === 'PASS' || gate.status === 'N_A')
            ? 'PASS'
            : 'NOT_CHECKED',
        reviewStatus: 'DRAFT',
        createdBy: actorId,
        createdAt: this.now(),
      })
      .returning()
    if (!revision) throw new Error('Research revision was not created')
    await tx
      .update(researchRuns)
      .set({ currentRevision: nextRevision, reviewStatus: 'DRAFT', version: run.version + 1, updatedAt: this.now() })
      .where(eq(researchRuns.id, runId))
    return revision
  })
  return revisionView(row)
}

export async function importArticleRevision(
  this: ResearchStudioServiceContext,
  actorId: bigint,
  runId: bigint,
  input: { expectedVersion: number },
) {
  const row = await this.db.transaction(async tx => {
    const { run, evidence } = await this.reviewContext(tx, actorId, runId, input.expectedVersion)
    const [link] = await tx
      .select()
      .from(researchArticleLinks)
      .where(eq(researchArticleLinks.runId, runId))
      .for('update')
    if (!link || run.linkedPostId !== link.postId || link.evidenceHash !== run.evidenceHash)
      fail(409, 'RESEARCH_ARTICLE_PROVENANCE', 'Linked article provenance is unavailable')
    const [post] = await tx.select().from(posts).where(eq(posts.id, link.postId)).for('update')
    const [parent] = await tx
      .select()
      .from(researchRevisions)
      .where(and(eq(researchRevisions.runId, runId), eq(researchRevisions.revision, run.currentRevision)))
    if (!post || post.status !== 'DRAFT' || !parent)
      fail(
        409,
        'RESEARCH_ARTICLE_NOT_APPROVED',
        'Only an existing unpublished linked article can be imported for review',
      )
    const structured = jsonObject(parent.structuredJson)
    delete structured.qa
    const draft = researchDraftSchema.safeParse({ ...structured, title: post.title })
    if (!draft.success) fail(409, 'RESEARCH_OUTPUT_INVALID', 'The linked research structure is unavailable')
    const qa = exactQa(evidence.qa).map((gate, index) =>
      index < 6 || gate.status === 'FAIL'
        ? gate
        : {
            ...gate,
            status: 'NOT_CHECKED' as const,
            evidence: [],
            reason: 'The imported article requires a new review.',
            reviewerId: null,
            reviewedAt: null,
          },
    )
    const [revision] = await tx
      .insert(researchRevisions)
      .values({
        runId,
        revision: run.currentRevision + 1,
        parentRevision: run.currentRevision,
        titleHash: titleHash(post.title),
        bodyHash: sha256(post.content),
        structuredJson: stableJson({ ...draft.data, qa }),
        content: post.content,
        qaStatus: 'NOT_CHECKED',
        reviewStatus: 'DRAFT',
        createdBy: actorId,
        createdAt: this.now(),
      })
      .returning()
    if (!revision) throw new Error('Research article revision was not imported')
    await tx
      .update(researchRuns)
      .set({
        currentRevision: revision.revision,
        reviewStatus: 'DRAFT',
        version: run.version + 1,
        updatedAt: this.now(),
      })
      .where(eq(researchRuns.id, runId))
    return revision
  })
  return revisionView(row)
}

export async function approve(
  this: ResearchStudioServiceContext,
  actorId: bigint,
  runId: bigint,
  input: { expectedVersion: number; revision: number; bodyHash: string },
) {
  await this.db.transaction(async tx => {
    const { run, evidence } = await this.reviewContext(tx, actorId, runId, input.expectedVersion)
    const [revision] = await tx
      .select()
      .from(researchRevisions)
      .where(and(eq(researchRevisions.runId, runId), eq(researchRevisions.revision, input.revision)))
      .for('update')
    if (
      !revision ||
      run.currentRevision !== input.revision ||
      revision.bodyHash !== input.bodyHash ||
      sha256(revision.content) !== input.bodyHash
    )
      fail(409, 'RESEARCH_REVISION_CONFLICT', 'Only the exact current revision can be approved')
    const structured = jsonObject(revision.structuredJson)
    const qaProblem = researchQaApprovalIssue({
      qa: structured.qa,
      structured,
      sources: evidence.sources,
      frozenQa: evidence.qa,
    })
    if (qaProblem) fail(409, 'RESEARCH_QA_FAILED', qaProblem)
    if (typeof structured.title !== 'string' || revision.titleHash !== titleHash(structured.title))
      fail(409, 'RESEARCH_ARTICLE_PROVENANCE', 'Revision title integrity check failed')
    const [updated] = await tx
      .update(researchRevisions)
      .set({
        reviewStatus: 'APPROVED',
        qaStatus: 'PASS',
        approvedBy: actorId,
        approvedBySnapshot: actorId,
        approvedAt: this.now(),
      })
      .where(and(eq(researchRevisions.id, revision.id), eq(researchRevisions.reviewStatus, 'DRAFT')))
      .returning({ id: researchRevisions.id })
    if (!updated) fail(409, 'RESEARCH_REVISION_CONFLICT', 'Revision was already reviewed')
    await tx
      .update(researchRuns)
      .set({ reviewStatus: 'APPROVED', version: run.version + 1, updatedAt: this.now() })
      .where(eq(researchRuns.id, runId))
  })
  return this.detail(actorId, runId)
}

export async function handoff(
  this: ResearchStudioServiceContext,
  actorId: bigint,
  runId: bigint,
  input: ResearchHandoffRequest,
) {
  researchHandoffRequestSchema.parse(input)
  const result = await this.db.transaction(async tx => {
    const { run, instrument, evidence } = await this.reviewContext(tx, actorId, runId, input.expectedVersion)
    const [revision] = await tx
      .select()
      .from(researchRevisions)
      .where(and(eq(researchRevisions.runId, runId), eq(researchRevisions.revision, input.revision)))
      .for('update')
    if (
      !revision ||
      run.currentRevision !== input.revision ||
      run.reviewStatus !== 'APPROVED' ||
      revision.reviewStatus !== 'APPROVED' ||
      !revision.approvedBySnapshot ||
      !revision.approvedAt ||
      revision.bodyHash !== input.bodyHash ||
      sha256(revision.content) !== input.bodyHash
    )
      fail(409, 'RESEARCH_ARTICLE_NOT_APPROVED', 'Only the exact current approved revision can be handed off')
    if (evidence.quality === 'FAILED' || evidence.quality === 'STALE')
      fail(409, 'RESEARCH_ARTICLE_NOT_APPROVED', 'Failed or stale research cannot be handed off')
    const structured = jsonObject(revision.structuredJson)
    const title = typeof structured.title === 'string' ? structured.title : ''
    if (!title || title.length > 255 || revision.titleHash !== titleHash(title))
      fail(409, 'RESEARCH_ARTICLE_PROVENANCE', 'Revision title integrity check failed')
    const qaProblem = researchQaApprovalIssue({
      qa: structured.qa,
      structured,
      sources: evidence.sources,
      frozenQa: evidence.qa,
    })
    if (qaProblem) fail(409, 'RESEARCH_QA_FAILED', qaProblem)
    if (!evidence.manifest.synthetic) {
      if (!sourceRecordsAreVerifiedAllowed(evidence.sources, ['publication_of_analysis_and_excerpts']))
        fail(409, 'RESEARCH_ARTICLE_PROVENANCE', 'A source does not permit publication of analysis and excerpts')
      const fresh = await researchPublicationFreshnessIssue({
        symbol: instrument.symbol,
        referenceSession: run.referenceSession ?? '',
        now: this.now(),
        latestCompletedSession: this.latestCompletedSession,
      })
      if (fresh) fail(409, fresh.code, fresh.message)
    }
    const [link] = await tx
      .select()
      .from(researchArticleLinks)
      .where(eq(researchArticleLinks.runId, runId))
      .for('update')
    const timestamp = this.now()
    if (link) {
      const [post] = await tx.select().from(posts).where(eq(posts.id, link.postId)).for('update')
      if (!post || run.linkedPostId !== post.id || link.evidenceHash !== run.evidenceHash)
        fail(409, 'RESEARCH_ARTICLE_PROVENANCE', 'Linked article provenance is incomplete')
      if (
        link.revisionId === revision.id &&
        link.bodyHash === revision.bodyHash &&
        link.titleHash === revision.titleHash &&
        sha256(post.content) === revision.bodyHash &&
        titleHash(post.title) === revision.titleHash
      )
        return { postId: post.id, created: false, status: post.status, access: post.access }
      if (post.status === 'PUBLISHED')
        fail(
          409,
          'RESEARCH_ARTICLE_NOT_APPROVED',
          'The linked article must be drafted before replacing its approved content',
        )
      await tx
        .update(posts)
        .set({
          title,
          content: revision.content,
          excerpt: null,
          excerptAuthored: false,
          status: 'DRAFT',
          access: 'MEMBER',
          publishedAt: null,
          updatedAt: timestamp,
        })
        .where(eq(posts.id, post.id))
      await tx
        .update(researchArticleLinks)
        .set({
          revisionId: revision.id,
          titleHash: revision.titleHash,
          bodyHash: revision.bodyHash,
          evidenceHash: evidence.hash,
          referenceSession: run.referenceSession,
        })
        .where(eq(researchArticleLinks.postId, post.id))
      await tx
        .update(researchRuns)
        .set({ version: run.version + 1, updatedAt: timestamp })
        .where(eq(researchRuns.id, runId))
      return { postId: post.id, created: false, status: 'DRAFT' as const, access: 'MEMBER' as const }
    }
    if (run.linkedPostId !== null || run.handoffPostId !== null)
      fail(409, 'RESEARCH_ARTICLE_PROVENANCE', 'A detached article link cannot be recreated silently')
    // An automatically derived excerpt would expose a Member article body as a public teaser.
    const [post] = await tx
      .insert(posts)
      .values({
        authorId: actorId,
        title,
        slug: `research-${instrument.symbol.toLowerCase()}-${runId}`,
        content: revision.content,
        excerpt: null,
        excerptAuthored: false,
        category: input.category,
        tags: input.tags.join(','),
        status: 'DRAFT',
        access: 'MEMBER',
        publishedAt: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      .returning()
    if (!post) throw new Error('Research handoff article was not created')
    await tx.insert(researchArticleLinks).values({
      postId: post.id,
      runId,
      revisionId: revision.id,
      titleHash: revision.titleHash,
      bodyHash: revision.bodyHash,
      evidenceHash: evidence.hash,
      referenceSession: run.referenceSession,
      createdAt: timestamp,
    })
    await tx
      .update(researchRuns)
      .set({ linkedPostId: post.id, handoffPostId: post.id, version: run.version + 1, updatedAt: timestamp })
      .where(eq(researchRuns.id, runId))
    return { postId: post.id, created: true, status: post.status, access: post.access }
  })
  return {
    postId: String(result.postId),
    runId: String(runId),
    revision: input.revision,
    created: result.created,
    status: result.status,
    access: result.access,
  }
}
