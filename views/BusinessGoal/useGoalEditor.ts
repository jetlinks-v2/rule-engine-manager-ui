import { computed, onScopeDispose, ref, shallowRef, watch, type Ref, type UnwrapNestedRefs } from 'vue'
import { accessChanged } from './goalAccess'
import { goalsApi } from '../../api/business-goals'
import { relationships, restoreSelections, scopeFields, subjectSelections, timingChoices, type Option, type Relationship } from './catalog'
import { evidenceFields, assessmentFields, outputKey, canAssess, limitText, type Output, buildDefinition, factRequest, fieldOf, usable, type FactRequest, isMinuteField, linkKey, maxNameLength, memberKey, type Clause, type Draft, type Field, type Link } from './model'

type Translate = (key: string, params?: Record<string, string>) => string

// Each lookup is tied to its upstream selection. A slow response can never populate a newer selection.
export function useChoices<T>(key: () => string | undefined, reload: Ref<number>, read: (signal: AbortSignal) => Promise<T[]>) {
  const items = shallowRef<T[]>([])
  const loading = ref(false)
  const failed = ref(false)
  const denied = ref(false)
  watch([key, reload], async ([value], _, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    items.value = []
    failed.value = denied.value = false
    loading.value = !!value
    if (!value) return
    try {
      const result = await read(controller.signal)
      if (!controller.signal.aborted) items.value = result
    } catch (error) {
      if (!controller.signal.aborted) {
        failed.value = true
        denied.value = accessChanged(error)
      }
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  }, { immediate: true, flush: 'sync' })
  return { items, loading, failed, denied }
}

export function useObjectSearch(type: () => string | undefined, reload: Ref<number>) {
  const objects = shallowRef<Option[]>([])
  const searching = ref(false)
  const searchFailed = ref(false)
  const more = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let version = 0
  let keyword = ''
  let page = 0
  async function fetchPage() {
    const current = type()
    if (!current) return
    const request = ++version
    searching.value = true
    searchFailed.value = false
    try {
      const result = await goalsApi.objects(current, keyword, page)
      if (request !== version) return
      objects.value = [...objects.value, ...result.options]
      more.value = result.more
      page++
    } catch {
      if (request === version) searchFailed.value = true
    } finally {
      if (request === version) searching.value = false
    }
  }
  function search(value = '') {
    clearTimeout(timer)
    version++
    searching.value = false
    searchFailed.value = false
    keyword = value
    page = 0
    objects.value = []
    more.value = false
    if (type()) timer = setTimeout(fetchPage, value ? 250 : 0)
  }
  function scroll(event: UIEvent) {
    const el = event.target as HTMLElement
    if (more.value && !searching.value && el.scrollHeight - el.scrollTop - el.clientHeight < 36) fetchPage()
  }
  watch([type, reload], () => search(), { immediate: true })
  onScopeDispose(() => { clearTimeout(timer); version++ })
  return { objects, searching, searchFailed, search, scroll }
}

export function useGoalEditor(source: Ref<Draft | undefined>, editing: Ref<boolean>, t: Translate) {
  const reload = ref(0)
  // 复用时仅按原目标读取授权摘要，不调用原范围的事实、结果或成员目录。
  const linked = useChoices(() => source.value?.requirementRef, reload,
    async signal => [await goalsApi.get(source.value!.requirementRef!, signal)])
  const original = computed(() => linked.items.value.find(g => g.id === source.value?.requirementRef && g.enabled)?.definition)
  const origin = () => original.value?.subject
  const linkedObject = useChoices(() => origin() && JSON.stringify(origin()), reload,
    async () => (await goalsApi.objects(origin()!.type, '', 0, origin()!.id)).options)
  const linkedScope = computed(() => {
    const target = origin()
    if (!target) return ''
    const label = linkedObject.items.value.find(item => item.value === target.id)?.label
    const name = types.items.value.find(item => item.value === target.members?.targetType)?.label
    return [label, name && t('each', { target: name })].filter(Boolean).join(' → ')
  })
  const root = () => source.value?.type
  const subject = () => source.value?.members?.targetType || root()
  const direct = () => source.value?.operation === 'condition'
  const search = useObjectSearch(() => editing.value ? root() : undefined, reload)
  const types = useChoices(() => source.value && 'all', reload, goalsApi.types)
  const instance = useChoices(() => source.value?.id && JSON.stringify([root(), source.value.id]), reload,
    async () => (await goalsApi.objects(root()!, '', 0, source.value!.id)).options)
  const instances = computed(() => [...new Map([...search.objects.value, ...instance.items.value].map(o => [o.value, o])).values()])
  const owner = () => source.value?.responsible
  const ownerSearch = useObjectSearch(() => editing.value ? owner()?.type : undefined, reload)
  const person = useChoices(() => owner()?.id && JSON.stringify(owner()), reload,
    async () => (await goalsApi.objects(owner()!.type!, '', 0, owner()!.id)).options)
  const people = computed(() => [...new Map([...ownerSearch.objects.value, ...person.items.value].map(o => [o.value, o])).values()])
  const ownerName = computed(() => person.items.value.find(o => o.value === owner()?.id)?.label)

  // 只有用户选择已有结果时才读取目录。按页加载，回显时定位完整的绑定与版本。
  const outputs = shallowRef<Output[]>([])
  const outputCursor = ref<string>()
  const outputBusy = ref(false)
  const outputError = ref(false)
  let directory: AbortController | undefined
  async function moreOutputs() {
    const value = source.value
    if (!value?.type || !value.id || !value.data || outputBusy.value || !directory) return
    const { signal } = directory
    outputBusy.value = true
    outputError.value = false
    try {
      const page = await goalsApi.outputs({ type: value.type, id: value.id, members: value.members }, outputCursor.value, signal)
      if (signal.aborted) return
      outputs.value = [...outputs.value, ...page.items.flatMap(item =>
        item.source?.form === 'members' && item.combinable && item.historical
          ? [item, { ...item, wholeRatio: true }] : [item])]
      outputCursor.value = page.next
    } catch {
      if (!signal.aborted) outputError.value = true
    } finally {
      if (!signal.aborted) outputBusy.value = false
    }
  }
  const output = computed(() => outputs.value.find(o => source.value?.metric && outputKey(o) === outputKey(source.value.metric)))
  watch([() => source.value?.data && editing.value && JSON.stringify([root(), source.value?.id, source.value.members && linkKey(source.value.members)]), reload], async ([key], _, onCleanup) => {
    const controller = directory = new AbortController()
    onCleanup(() => controller.abort())
    outputs.value = []
    outputBusy.value = outputError.value = false
    outputCursor.value = undefined
    if (!key) return
    const find = source.value?.metric
    // 已授权的存量配置只回显原引用，不能从旧目录再创建一个范围。
    if (find?.series && source.value?.boundary) {
      outputs.value = [{ ...find, unit: source.value.boundary.unit, name: '', label: source.value.outputLabel || t('reported'),
        historical: !!find.previous, combined: source.value.boundary.groupBy === 'root', combinable: false }]
      return
    }
    do {
      await moreOutputs()
    } while (!controller.signal.aborted && find && !find.source && !output.value && outputCursor.value && !outputError.value)
    // 旧单项仅在原承载、版本及单位唯一时反显。保存时由服务端再次精确验证。
    if (!controller.signal.aborted && find && !find.source && !find.template && !find.series && !outputError.value &&
        source.value?.metric === find && !outputCursor.value) {
      const matches = outputs.value.filter(item => item.template && item.unit === source.value?.boundary?.unit &&
        outputKey({ ...item, template: undefined }) === outputKey(find))
      if (matches.length === 1) source.value.metric = { ...find, template: matches[0].template }
    }
  }, { immediate: true, flush: 'sync' })
  const scopeLinks = useChoices(() => source.value?.id && (editing.value || source.value.members || !direct()) ? root() : undefined,
    reload, () => goalsApi.relations(root()!))
  const memberLinks = useChoices(() => source.value?.members && editing.value ? subject() : undefined, reload,
    () => goalsApi.relations(subject()!))
  const scopes = computed(() => relationships(root()!, scopeLinks.items.value, types.items.value))
  const relations = computed(() => source.value?.members
    ? relationships(subject()!, memberLinks.items.value, types.items.value) : scopes.value)
  // 范围筛选只能使用整个原范围都具备的事实。其余选择只检查筛选后仍适用的对象。
  function useFacts(request: () => FactRequest | undefined) {
    const resource = useChoices(() => editing.value ? JSON.stringify(request()) : undefined, reload, async signal =>
      [await goalsApi.facts(request()!, signal)])
    const result = computed(() => resource.items.value[0])
    const options = computed(() => {
      const data = result.value
      const type = request()?.relation?.targetType || request()?.subject.members?.targetType || subject()
      return data && type ? scopeFields(type, data, t('yes'), t('no')) : []
    })
    return { ...resource, result, options }
  }
  const base = useFacts(() => {
    const value = source.value
    if (value?.type && value.id) return { subject: { type: value.type, id: value.id, members: value.members } }
  })
  const filterFields = computed(() => restoreSelections(base.options.value, subjectSelections(source.value)))
  const request = computed(() => source.value && factRequest(source.value, filterFields.value))
  const filtered = useFacts(() => request.value?.applicableWhen ? request.value : undefined)
  const effective = computed(() => request.value && (request.value.applicableWhen ? filtered : base))
  const roster = useFacts(() => {
    const value = source.value
    const members = value?.timing?.assessedBy?.population?.members
    if (value?.type && value.id && members) return { subject: { type: value.type, id: value.id, members } }
  })
  const population = computed(() => {
    const fields = roster.options.value.filter(f => usable(f) && f.member.kind === 'property')
    const records = roster.result.value
    const times = fields.filter(f => f.time)
    const units = fields.filter(f => f.reference?.targetType === source.value?.timing?.assessedBy?.targetType
      && times.some(start => start.member.providerId === f.member.providerId && start.member.memberId === f.referenceAt))
    return { available: !!records?.retained && !records.partial && units.length > 0, units, times }
  })
  const subjectFields = computed(() => restoreSelections(effective.value?.options.value || [], subjectSelections(source.value)))
  const incompleteScope = computed(() => !!source.value?.filters.length && !!base.result.value && !request.value)
  const scopeTotal = computed(() => base.result.value?.total)
  const scopeCount = computed(() => effective.value?.result.value?.total)

  // 相同目标类型经不同方向、关系可达的实例不同。只解析实际选中的路径。
  const path = (relation?: Link) => request.value && relation ? { ...request.value, relation } : undefined
  const related = useFacts(() => path(source.value?.relation))
  const exception = useFacts(() => path(source.value?.timing?.exemption?.relation))
  const noRelated = computed(() => related.result.value?.total === 0)
  const noExceptions = computed(() => exception.result.value?.total === 0)
  const timingModes = computed(() => timingChoices(subjectFields.value, relations.value.length > 0))
  const candidateFields = computed(() => {
    const value = source.value
    return restoreSelections(related.options.value, [value?.timing?.fulfilledAt, value?.timing?.evidenceFor,
      ...(value?.conditions || []).map(c => c.member), ...(value?.timing?.pending || []).map(c => c.member)])
  })
  const exceptionFields = computed(() => {
    const exemption = source.value?.timing?.exemption
    return restoreSelections(exception.options.value, [exemption?.start, exemption?.end,
      ...(exemption?.when || []).map(c => c.member)])
  })
  const fields = computed(() => direct() ? subjectFields.value : candidateFields.value)
  const limited = computed(() => effective.value?.result.value?.partial || related.result.value?.partial ||
    exception.result.value?.partial)
  const partial = computed(() => [...subjectFields.value, ...candidateFields.value, ...exceptionFields.value]
    .some(f => !usable(f, !!f.history)))
  const resources = computed(() => [
    types, instance, person, scopeLinks, linked,
    ...(!source.value?.data ? [memberLinks, base, filtered, related, exception, roster] : []),
  ])
  const loading = computed(() => resources.value.some(resource => resource.loading.value))
  const denied = computed(() => resources.value.some(resource => resource.denied.value))
  const failed = computed(() => outputError.value || ownerSearch.searchFailed.value || resources.value.some(resource => resource.failed.value) || (editing.value && search.searchFailed.value))
  const lookup = (options: Relationship[], link?: Link) => link && options.find(item => item.value === linkKey(link))
  const object = computed(() => instance.items.value.find(option => option.value === source.value?.id))
  const scope = computed(() => lookup(scopes.value, source.value?.members))
  const relation = computed(() => lookup(relations.value, source.value?.relation))
  const unavailable = computed(() => {
    const value = source.value
    const clock = value?.timing
    const exception = clock?.exemption
    const missing = (rows: Clause[], options: Field[]) => rows.some(row => {
      const field = fieldOf(options, row)
      return row.member && (!field || !usable(field))
    })
    if (!editing.value || !value || loading.value) return false
    if (value.responsible?.id && !ownerName.value) return true
    const list = clock?.assessedBy?.population
    if (list && (!population.value.available || !lookup(scopes.value, list.members)
      || list.unit && !population.value.units.some(f => memberKey(f.member) === memberKey(list.unit!))
      || list.until && !population.value.times.some(f => memberKey(f.member) === memberKey(list.until!)))) return true
    if (value.requirementRef) return !original.value?.requirement?.timing
    if (value.data && !value.metric) return false
    if (value.data && value.metric && !outputBusy.value && (!output.value || !value.boundary || !value.metric.series && !canAssess(output.value, value.metric, value.boundary))) return true
    if (value.type && !types.items.value.some(option => option.value === value.type) ||
        value.id && !object.value || value.members && !scope.value || missing(value.filters, filterFields.value)) return true
    if (incompleteScope.value) return false
    const subjects = subjectFields.value
    const missingTimes = (members: Array<Clause['member']>, options: Field[]) => members.some(m =>
      m && !options.some(f => usable(f) && f.time && memberKey(f.member) === memberKey(m)))
    return !!(
      clock && !timingModes.value.includes(clock.type) ||
      clock?.evidenceFor && !evidenceFields(candidateFields.value, value).some(f =>
        memberKey(f.member) === memberKey(clock.evidenceFor!)) ||
      clock?.assessedBy && !assessmentFields(subjects, clock).some(f => f.reference?.targetType === clock.assessedBy!.targetType &&
        memberKey(f.member) === memberKey(clock.assessedBy!.member)) ||
      clock?.sample && !subjects.some(f => usable(f, true) && memberKey(f.member) === memberKey(clock.sample!)) ||
      clock?.field && !subjects.some(f => usable(f) && isMinuteField(f) && memberKey(f.member) === memberKey(clock.field!)) ||
      missingTimes([clock?.startedAt, clock?.dueAt, clock?.activeFrom, clock?.activeUntil], subjects) ||
      missingTimes([clock?.fulfilledAt], candidateFields.value) ||
      clock?.cases.some(c => missing(c.when, subjects)) ||
      clock && missing(clock.pending, candidateFields.value) ||
      exception?.relation && !lookup(relations.value, exception.relation) ||
      missingTimes([exception?.start, exception?.end], exceptionFields.value) ||
      exception && missing(exception.when, exceptionFields.value) ||
      value.relation && !relation.value || missing(value.conditions, fields.value))
  })
  function describe(rows: Clause[], options: Field[]) {
    return rows.map(row => {
      const field = fieldOf(options, row)
      const display = field?.reference ? field.name : field?.time && row.value != null ? new Date(Number(row.value)).toLocaleString()
        : field?.choices?.find(choice => choice.value === row.value)?.label ?? row.value
      return t('comparisonText', { field: field?.name || '', operator: t(row.operator), value: String(display ?? ''), unit: field?.unit || '' })
    }).join(t('and'))
  }
  const shareLabel = (n?: number) => n == null ? '' : t('shareLabel', { n: String(n) })
  const summary = computed(() => {
    const value = source.value
    if (value?.data && value.boundary && value.metric) return [object.value?.label, scope.value?.name,
      value.members && t(value.boundary.groupBy === 'root' ? 'scopeWhole' : value.boundary.subjectMinimum == null ? 'subjectGroup' : 'share'), output.value?.name,
      output.value?.label || value.outputLabel, t(value.metric.cycle), value.metric.previous && t('lastPeriod'), limitText(value.boundary), shareLabel(value.boundary.subjectMinimum)].filter(Boolean).join(' · ')
    if (value?.requirementRef) return [original.value?.name, linkedScope.value].filter(Boolean).join(' · ')
    if (!value?.operation || !object.value || unavailable.value) return ''
    const subjectName = scope.value
      ? t('scopeText', { name: object.value.label, link: scope.value.name, target: scope.value.target })
      : t('one', { name: object.value.label })
    if (!editing.value) return subjectName
    const filter = value.filters.length ? t('only', { filter: describe(value.filters, filterFields.value) }) : ''
    const what = describe(value.conditions, fields.value)
    if (value.timing) {
      const clock = value.timing
      const focus = clock.sample ? subjectFields.value.find(f => memberKey(f.member) === memberKey(clock.sample!))?.name : relation.value?.name
      const basis = clock.sample ? t('sampleBasis') : clock.fulfilledAt &&
        candidateFields.value.find(f => memberKey(f.member) === memberKey(clock.fulfilledAt!))?.name
      const duration = clock.dueAt ? t('dueBy') + ' ' + (subjectFields.value.find(f => memberKey(f.member) === memberKey(clock.dueAt!))?.name || '') : clock.cases.length ? clock.cases.map(c => describe(c.when, subjectFields.value) + ' · ' + c.minutes + t('minutes')).join(' / ')
        : clock.field ? subjectFields.value.find(f => memberKey(f.member) === memberKey(clock.field!))?.name : clock.minutes + t('minutes')
      const group = clock.assessedBy && assessmentFields(subjectFields.value, clock).find(f =>
        f.reference?.targetType === clock.assessedBy!.targetType && memberKey(f.member) === memberKey(clock.assessedBy!.member))
      const proof = clock.evidenceFor && evidenceFields(candidateFields.value, value)
        .find(f => memberKey(f.member) === memberKey(clock.evidenceFor!))
      return [subjectName, filter, t(clock.type), duration, focus, basis, proof && t('uniqueEvidence', { name: proof.name }), what, group && t('byAssessed', { name: group.name }), value.assessment && t(clock.period) + ' ≥ ' + value.assessment.minimum + '%', shareLabel(value.subjectMinimum)].filter(Boolean).join(' · ')
    }
    const rule = direct() ? what : t(value.operation + 'Rule', { relation: relation.value?.name || '', target: relation.value?.target || '',
      filter: what ? t('qualified', { what }) : '' })
    return [t('summary', { subject: subjectName, filter, rule }), shareLabel(value.subjectMinimum)].filter(Boolean).join(' · ')
  })
  const autoName = computed(() => {
    const value = source.value
    if (value?.data && output.value) return [object.value?.label, scope.value?.name, output.value.name, output.value.label,
      value.members && t(value.boundary?.groupBy === 'root' ? 'scopeWhole' : value.boundary?.subjectMinimum != null ? 'share' : 'subjectGroup')].filter(Boolean).join(' · ').slice(0, maxNameLength)
    if (!value?.operation || !object.value) return t('auto')
    const focus = value.timing?.sample ? [subjectFields.value.find(f => memberKey(f.member) === memberKey(value.timing!.sample!))?.name] : direct() ? value.conditions.map(row => fieldOf(fields.value, row)?.name).filter(Boolean)
      : [relation.value?.name]
    const name = [...new Set(focus)].filter(Boolean).join('、')
    return [object.value.label, scope.value?.name, name && t('autoGoal', { name })].filter(Boolean).join(' · ').slice(0, maxNameLength)
  })
  const definition = computed(() => {
    const value = source.value
    if (value?.responsible?.id && !ownerName.value) return
    if (value?.requirementRef) {
      if (!loading.value && !failed.value && !unavailable.value && original.value) return buildDefinition(value, [], [])
      return
    }
    if (value?.data) {
      if (loading.value || unavailable.value || failed.value || !object.value || !output.value || outputBusy.value) return
      return buildDefinition({ ...value, name: value.name.trim() || autoName.value }, [], [])
    }
    if (!value?.id || !request.value || unavailable.value || failed.value || loading.value || !object.value) return
    return buildDefinition({ ...value, name: value.name.trim() || autoName.value }, subjectFields.value, candidateFields.value, exceptionFields.value, filterFields.value)
  })
  const details = computed<Record<string, string>>(() => {
    const rule = source.value
    const result: Record<string, string> = {}
    if (!rule) return result
    if (!editing.value && (rule.conditions.length || rule.filters.length)) return result
    const when = describe(rule.filters, filterFields.value)
    const what = describe(rule.conditions, fields.value)
    if (when) result.excluded = t('excludedDetail', { when })
    if (relation.value) {
      const { name: relationName, target } = relation.value
      for (const key of ['notFound', 'found', 'prohibited', 'absent', 'noQualified']) {
        result[key] = t(key + 'Detail', { relation: relationName, target, what })
      }
    } else if (what) {
      result.unmet = t('unmetDetail', { what })
      result.meets = t('meetsDetail', { what })
    }
    return result
  })
  return { denied, original, linkedScope, ownerSearch, people, ownerName, outputs, outputCursor, outputBusy, moreOutputs, output,
    details, limited, filterFields, incompleteScope, noRelated, noExceptions, scopeTotal, scopeCount, partial, exceptionFields, timingModes, types: types.items,
    instances, scopes, relations, subjectFields, fields, population,
    search: search.search, scroll: search.scroll, searching: search.searching, loading, failed, unavailable,
    refresh: () => { reload.value++ }, definition, autoName, summary }
}

export type Editor = UnwrapNestedRefs<ReturnType<typeof useGoalEditor>>
