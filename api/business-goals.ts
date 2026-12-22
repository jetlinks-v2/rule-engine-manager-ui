import { request } from '@jetlinks-web/core'
import { relationObjectsApi } from '@jetlinks-web-core/api/relation-objects'
import type { RelationInfo } from '@jetlinks-web-core/types/relation'
import { objectCapabilitiesApi } from '@jetlinks-web-core/object-capability/api'
import type { Focus, Occurrence, Attribution, Definition, Output, Rate, Progress, Goal, FactRequest, Summary, SubjectPage, PendingPage, EvidencePage, PageRequest, ObjectId } from '../views/BusinessGoal/model'
import type { TracePage, TraceRequest, Closure, Changes, FulfilmentQuery, FulfilmentPage, PeriodPage, Impact, Review, ReviewPage, ReviewRequest, ReviewSubjects } from '../views/BusinessGoal/reviews'
import { typeOptions, type ScopeFacts } from '../views/BusinessGoal/catalog'

const base = '/rule-engine/business-goals'
const objects = objectCapabilitiesApi({ request })
const options = { hiddenError: true }

async function read<T>(operation: Promise<unknown>): Promise<T> {
  const response = await operation as { status: number; result: T }
  if (response.status !== 200) throw Object.assign(new Error('Request failed'), { status: response.status })
  return response.result
}

export type Acceptance = { revision: number; at: number; name: string; basisVersion: string }

export type ReservationAction = 'cancel' | 'replace'
export type Reservation = {
  revision: number; activeRevision: number; scheduledRevision?: number; plannedAt?: number; holdFrom?: number
  handover: boolean; due: boolean; blocked: boolean; allowedActions: ReservationAction[]
  at?: number; basisVersion?: string; abandoned?: Definition; current?: Definition
  lapsed?: boolean; acceptedAt?: number; ownReason?: string
}

export const goalsApi = {
  reservation: (id: string, expectedRevision: number, action: ReservationAction | undefined, signal: AbortSignal) =>
    read<Reservation>(request.post(`${base}/${encodeURIComponent(id)}/reservation/_preview`,
      { expectedRevision, action }, { ...options, signal })),
  resolve: (id: string, plan: Reservation, action: ReservationAction, reason: string) =>
    read<Reservation>(request.post(`${base}/${encodeURIComponent(id)}/reservation/_resolve`,
      { expectedRevision: plan.revision, action, at: plan.at ?? undefined, basisVersion: plan.basisVersion, reason }, options)),
  candidates: (cursor: string | undefined, signal: AbortSignal, pending = false) =>
    read<{ items: { id: string; name: string; revision?: number }[]; next?: string }>(request.get(
      `${base}/handover/_candidates`, { cursor, pending: pending || undefined }, { ...options, signal })),
  previewHandover: (id: string, signal: AbortSignal) => read<Acceptance>(request.post(
    `${base}/${encodeURIComponent(id)}/handover/_preview`, {}, { ...options, signal })),
  handover: (id: string, plan: Acceptance, reason: string) => read<Omit<Acceptance, 'basisVersion'>>(request.post(
    `${base}/${encodeURIComponent(id)}/_handover`,
    { expectedRevision: plan.revision, at: plan.at, basisVersion: plan.basisVersion, reason }, options)),
  list: (cursor?: string, initial = false, signal?: AbortSignal, filters?: { mine: boolean; gap: boolean; attention?: Focus; dueBefore?: number }) =>
    read<{ items: Summary[]; next?: string; initial?: Goal; capabilities?: string[] }>(request.get(
      base, { ...filters, ...(initial && !cursor ? { view: 'progress' } : { cursor }) }, { ...options, signal }
    )),
  get: (id: string, signal?: AbortSignal, dueBefore?: number) => read<Goal>(request.get(
    `${base}/${encodeURIComponent(id)}/progress`, { dueBefore }, { ...options, signal })),
  attribution: (id: string, resultVersion: string, signal: AbortSignal) => read<Attribution>(request.get(
    `${base}/${encodeURIComponent(id)}/attribution`, { resultVersion }, { ...options, signal })),
  pendingPeriods: (id: string, cursor: string | undefined, signal: AbortSignal) =>
    read<{ items: { reviewId: string; periodStart: number; reasons: Focus[] }[]; next?: string }>(request.post(
      `${base}/${encodeURIComponent(id)}/attention/_query`, { cursor, size: 20 }, { ...options, signal })),
  occurrences: (id: string, query: { resultVersion?: string; reviewId?: string; cursor?: string; openOnly?: boolean }, signal: AbortSignal) =>
    read<{ items: Occurrence[]; next?: string }>(request.post(
      `${base}/${encodeURIComponent(id)}/attention/_query`, { ...query, size: 20 }, { ...options, signal })),
  trace: (id: string, query: TraceRequest, signal: AbortSignal) =>
    read<TracePage>(request.post(`${base}/${encodeURIComponent(id)}/attention/_query?view=trace`,
      { ...query, size: 32 }, { ...options, signal })),
  fulfilment: (query: FulfilmentQuery, signal: AbortSignal) =>
    read<FulfilmentPage>(request.post(`${base}/periods/${query.selection ? '_history' : '_query'}`, query.selection
      ? { from: query.from, until: query.until, selection: query.selection, responsible: query.responsible,
          cursor: query.cursor, attention: query.attention }
      : query, { ...options, signal })),
  periods: (id: string, from: number, until: number, cursor: string | undefined, signal: AbortSignal) =>
    read<PeriodPage>(request.post(`${base}/${encodeURIComponent(id)}/periods/_query`, { from, until, cursor }, { ...options, signal })),
  impact: (id: string, reviewId: string, signal: AbortSignal) => read<Impact>(request.post(
    `${base}/${encodeURIComponent(id)}/reviews/${encodeURIComponent(reviewId)}/_preview`, {}, { ...options, signal })),
  reviews: (id: string, cursor: string | undefined, signal: AbortSignal) => read<ReviewPage>(request.get(
    `${base}/${encodeURIComponent(id)}/reviews`, { cursor }, { ...options, signal })),
  reviewDifferences: (id: string, reviewId: string, compareTo: string, cursor: string | undefined, signal: AbortSignal) =>
    read<Changes>(request.get(`${base}/${encodeURIComponent(id)}/reviews/${encodeURIComponent(reviewId)}/subjects`,
      { compareTo, cursor }, { ...options, signal })),
  reviewSubjects: (id: string, reviewId: string, cursor: string | undefined, signal: AbortSignal) =>
    read<ReviewSubjects>(request.get(`${base}/${encodeURIComponent(id)}/reviews/${encodeURIComponent(reviewId)}/subjects`,
      { cursor }, { ...options, signal })),
  report: (id: string, reviewId: string, signal: AbortSignal) => read<Review>(request.get(
    `${base}/${encodeURIComponent(id)}/reviews/${encodeURIComponent(reviewId)}`, undefined, { ...options, signal })),
  review: (id: string, body: ReviewRequest) => read<Review>(request.post(
    `${base}/${encodeURIComponent(id)}/_review`, body, options)),
  previous: (id: string, query: PageRequest, signal: AbortSignal) => read<{ window?: Rate; checkedAt: number; result?: Progress }>(request.post(
    `${base}/${encodeURIComponent(id)}/previous/_query`, query, { ...options, signal })),
  explanation: (id: string, query: PageRequest, signal: AbortSignal) => read<{ text?: string }>(request.post(
    `${base}/${encodeURIComponent(id)}/explanation/_query`, query, { ...options, signal })),
  subjects: (id: string, query: PageRequest, signal: AbortSignal) => read<SubjectPage>(request.post(
    `${base}/${encodeURIComponent(id)}/subjects/_query`, query, { ...options, signal })),
  pending: (id: string, query: Pick<PageRequest, 'resultVersion' | 'size' | 'cursor'> & { dueBefore: number }, signal: AbortSignal) =>
    read<PendingPage>(request.post(`${base}/${encodeURIComponent(id)}/pending/_query`, query, { ...options, signal })),
  evidence: (id: string, query: PageRequest, signal: AbortSignal) => read<EvidencePage>(request.post(
    `${base}/${encodeURIComponent(id)}/evidence/_query`, query, { ...options, signal })),
  preview: (definition: Definition, editing?: Goal, signal?: AbortSignal) => {
    const query = editing ? `&editingId=${encodeURIComponent(editing.id)}&expectedRevision=${editing.revision}` : ''
    return read<Progress>(request.post(`${base}/_preview?view=progress${query}`, definition, { ...options, signal }))
  },
  publish: (id: string, revision: number, definition: Definition, basisVersion?: string) => read<Goal>(request.post(
    `${base}/${encodeURIComponent(id)}/_publish?view=progress&expectedRevision=${revision}${basisVersion ? '&basisVersion=' + encodeURIComponent(basisVersion) : ''}`, definition, options)),
  closure: (id: string, purpose: 'summary' | 'disable', cursor: string | undefined, signal: AbortSignal, full = false) =>
    read<Closure>(request.post(`${base}/${encodeURIComponent(id)}/closure/_query`, full ? { purpose, full } : { purpose, cursor }, { ...options, signal })),
  disable: (goal: Pick<Goal, 'id' | 'revision'>, impactVersion?: string) => read<Goal>(request.post(
    `${base}/${encodeURIComponent(goal.id)}/_disable?expectedRevision=${goal.revision}${impactVersion ? `&impactVersion=${encodeURIComponent(impactVersion)}` : ''}`, {}, options)),
  types: async () => typeOptions(await objects.types()),
  relations: (type: string) => read<RelationInfo[]>(request.get(
    `/relation/${encodeURIComponent(type)}/relations/_all`, undefined, options)),
  outputs: (subject: NonNullable<Definition['subject']>, cursor?: string, signal?: AbortSignal) =>
    read<{ items: Output[]; next?: string }>(request.post(
      `${base}/_outputs${cursor ? '?cursor=' + encodeURIComponent(cursor) : ''}`, subject, { ...options, signal })),
  facts: (scope: FactRequest, signal?: AbortSignal) =>
    read<ScopeFacts>(request.post(`${base}/_facts`, scope, { ...options, signal })),
  async objects(type: string, keyword: string, pageIndex: number, id?: string) {
    const terms = id ? [{ column: 'id', value: id }] : keyword.trim()
      ? [{ column: 'name', termType: 'like', value: `%${keyword.trim()}%` }] : []
    const page = await relationObjectsApi.objects(type, { terms, pageIndex, pageSize: 20, paging: true, includes: ['id', 'name'] })
    return { options: page.data.flatMap(({ id, name }) => name && name !== id ? [{ value: id, label: name }] : []),
      more: (pageIndex + 1) * 20 < page.total }
  },
  async names(items: { subject: ObjectId; witness?: ObjectId; assessed?: ObjectId; handling?: ObjectId[] }[]) {
    const names = new Map<string, string>()
    const types = new Map<string, Set<string>>()
    for (const item of items) {
      for (const object of [item.subject, item.witness, item.assessed, ...item.handling || []]) {
        if (!object) continue
        const ids = types.get(object.type) ?? new Set<string>()
        ids.add(object.id)
        types.set(object.type, ids)
      }
    }
    await Promise.all(Array.from(types, async ([type, ids]) => {
      const { data } = await relationObjectsApi.objects(type, {
        pageIndex: 0, pageSize: ids.size, includes: ['id', 'name'],
        terms: [{ column: 'id', termType: 'in', value: Array.from(ids) }],
      })
      data.forEach(row => { if (row.name && row.name !== row.id) names.set(`${type}:${row.id}`, row.name) })
    }))
    return names
  },
}
