import type { LocationQueryRaw } from 'vue-router'
import type { Asmr, AsmrListReq, Tag } from '~/types'
import { computed, nextTick, onScopeDispose, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { asmrApi } from '~/apis/asmr'
import { tagApi } from '~/apis/game'
import {
  ASMR_ORDER_OPTIONS,
  DEFAULT_ASMR_ORDER,
  uniqueById,
} from '~/utils/asmr'
import { savePageSnapshot, takePageSnapshot } from '~/utils/scrollRestore'

const PAGE_SIZE = 24
const DEBOUNCE_MS = 450
const SNAPSHOT_PAGE = 'asmr-list'

interface AsmrListSnapshot {
  filters: {
    keyword: string
    full_text: boolean
    tags: number[]
    staff: string
    order_by: string
  }
  list: Asmr[]
  total: number
  page: number
  hasMore: boolean
  tags: Tag[]
  tagsLoaded: boolean
}

function normalizeOrder(order?: string | null) {
  return ASMR_ORDER_OPTIONS.some(option => option.value === order)
    ? order as string
    : DEFAULT_ASMR_ORDER
}

export function useAsmrList() {
  const route = useRoute()
  const router = useRouter()

  const filters = reactive<AsmrListReq>({
    keyword: '',
    full_text: false,
    tags: [],
    staff: '',
    page: 1,
    page_size: PAGE_SIZE,
    order_by: DEFAULT_ASMR_ORDER,
  })

  const list = ref<Asmr[]>([])
  const total = ref(0)
  const loading = ref(false)
  const initialLoading = ref(true)
  const hasMore = ref(false)
  const error = ref('')
  const loadMoreError = ref(false)
  const tags = ref<Tag[]>([])
  const tagsLoading = ref(false)
  const tagsError = ref(false)
  const ready = ref(false)

  let listToken = 0
  let appendInFlight = false
  let debounceTimer: ReturnType<typeof setTimeout> | undefined
  let tagsLoaded = false

  const displayTotal = computed(() => Math.max(total.value, list.value.length))
  const hasActiveFilters = computed(() => (
    !!filters.keyword.trim()
    || filters.tags.length > 0
    || !!filters.staff.trim()
    || filters.full_text
    || filters.order_by !== DEFAULT_ASMR_ORDER
  ))

  function requestBody(page: number): AsmrListReq {
    return {
      keyword: filters.keyword.trim(),
      full_text: filters.full_text,
      tags: [...filters.tags],
      staff: filters.staff.trim(),
      page,
      page_size: PAGE_SIZE,
      order_by: normalizeOrder(filters.order_by),
    }
  }

  function restoreFromUrl() {
    const q = route.query
    if (q.keyword)
      filters.keyword = String(q.keyword)
    if (q.staff)
      filters.staff = String(q.staff)
    if (q.full_text === 'true' || q.full_text === '1')
      filters.full_text = true
    if (q.order_by)
      filters.order_by = normalizeOrder(String(q.order_by))
    if (q.tags) {
      const raw = Array.isArray(q.tags) ? q.tags : [q.tags]
      const ids = raw
        .map(value => Number(value))
        .filter(id => Number.isFinite(id) && id > 0)
      filters.tags = [...new Set(ids)]
    }
  }

  function syncUrl() {
    const query: LocationQueryRaw = {}
    if (filters.keyword.trim())
      query.keyword = filters.keyword.trim()
    if (filters.tags.length)
      query.tags = filters.tags.map(String)
    if (filters.staff.trim())
      query.staff = filters.staff.trim()
    if (filters.full_text)
      query.full_text = 'true'
    if (filters.order_by !== DEFAULT_ASMR_ORDER)
      query.order_by = filters.order_by
    router.replace({ query })
  }

  async function loadTags() {
    tagsLoading.value = true
    tagsError.value = false
    try {
      const res = await tagApi.listByMedia('asmr')
      tags.value = res.data?.list ?? []
      tagsLoaded = true
    }
    catch {
      tagsError.value = true
    }
    finally {
      tagsLoading.value = false
    }
  }

  // 重置搜索：丢弃在途请求、回到第一页
  async function search() {
    const token = ++listToken
    appendInFlight = false
    loading.value = true
    error.value = ''
    loadMoreError.value = false

    try {
      const res = await asmrApi.search(requestBody(1))
      if (token !== listToken)
        return

      const rows = uniqueById(res.data?.list ?? [])
      list.value = rows
      total.value = Math.max(Number(res.data?.total) || 0, rows.length)
      filters.page = 2
      hasMore.value = rows.length === PAGE_SIZE
        && (total.value <= 0 || list.value.length < total.value)
      syncUrl()
    }
    catch {
      if (token === listToken)
        error.value = 'ASMR 列表加载失败，请稍后重试'
    }
    finally {
      if (token === listToken) {
        loading.value = false
        initialLoading.value = false
      }
    }
  }

  async function loadMore() {
    if (loading.value || appendInFlight || !hasMore.value)
      return

    appendInFlight = true
    const token = listToken
    loading.value = true
    loadMoreError.value = false

    try {
      const res = await asmrApi.search(requestBody(filters.page))
      if (token !== listToken)
        return

      const rows = res.data?.list ?? []
      const existing = new Set(list.value.map(item => item.id))
      // 后端补全查询不保证顺序，分页需去重
      const fresh = uniqueById(rows.filter(item => !existing.has(item.id)))
      list.value.push(...fresh)
      total.value = Math.max(Number(res.data?.total) || 0, list.value.length)
      filters.page++
      // 整页无新增（后端排序不稳定）时停止，避免无限循环
      hasMore.value = rows.length === PAGE_SIZE
        && fresh.length > 0
        && (total.value <= 0 || list.value.length < total.value)
    }
    catch {
      if (token === listToken)
        loadMoreError.value = true
    }
    finally {
      if (token === listToken)
        loading.value = false
      appendInFlight = false
    }
  }

  function debouncedSearch() {
    clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => search(), DEBOUNCE_MS)
  }

  function searchNow() {
    clearTimeout(debounceTimer)
    return search()
  }

  function resetFilters() {
    filters.keyword = ''
    filters.tags = []
    filters.staff = ''
    filters.full_text = false
    filters.order_by = DEFAULT_ASMR_ORDER
    return searchNow()
  }

  function refresh() {
    return searchNow()
  }

  async function init(): Promise<number | null> {
    const snapshot = takePageSnapshot<AsmrListSnapshot>(SNAPSHOT_PAGE, route.fullPath)
    if (snapshot && snapshot.state.list.length) {
      const saved = snapshot.state
      filters.keyword = saved.filters.keyword
      filters.full_text = saved.filters.full_text
      filters.tags = [...saved.filters.tags]
      filters.staff = saved.filters.staff
      filters.order_by = saved.filters.order_by
      filters.page = saved.page
      list.value = [...saved.list]
      total.value = saved.total
      hasMore.value = saved.hasMore
      tags.value = [...saved.tags]
      tagsLoaded = saved.tagsLoaded
      error.value = ''
      loadMoreError.value = false
      loading.value = false
      initialLoading.value = false
      // 等待筛选 watcher 执行完再标记就绪，避免触发多余的搜索
      await nextTick()
      ready.value = true
      if (!tagsLoaded)
        void loadTags()
      return snapshot.scrollTop
    }

    restoreFromUrl()
    void loadTags()
    await search()
    ready.value = true
    return null
  }

  // 关键词由回车/按钮触发；其余筛选变化防抖后自动搜索
  watch(
    () => [filters.staff, filters.full_text, filters.order_by, [...filters.tags]],
    () => {
      if (ready.value)
        debouncedSearch()
    },
  )

  onScopeDispose(() => clearTimeout(debounceTimer))

  onBeforeRouteLeave((_to, from) => {
    if (initialLoading.value || !list.value.length)
      return
    savePageSnapshot<AsmrListSnapshot>(SNAPSHOT_PAGE, from.fullPath, {
      filters: {
        keyword: filters.keyword,
        full_text: filters.full_text,
        tags: [...filters.tags],
        staff: filters.staff,
        order_by: filters.order_by,
      },
      list: [...list.value],
      total: total.value,
      page: filters.page,
      hasMore: hasMore.value,
      tags: [...tags.value],
      tagsLoaded,
    })
  })

  return {
    filters,
    list,
    total: displayTotal,
    loading,
    initialLoading,
    hasMore,
    error,
    loadMoreError,
    tags,
    tagsLoading,
    tagsError,
    hasActiveFilters,
    orderOptions: ASMR_ORDER_OPTIONS,
    init,
    search,
    searchNow,
    loadMore,
    resetFilters,
    refresh,
    loadTags,
  }
}
