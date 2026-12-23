<script setup lang="ts">
import type { Comic, ComicLibrary, Tag } from '~/types'
import {
  ArrowLeft,
  Calendar,
  Close,
  Collection,
  Download,
  Edit,
  Folder,
  FolderAdd,
  FolderOpened,
  Link,
  Loading,
  MagicStick,
  Notebook,
  PriceTag,
  Reading,
  Refresh,
  RefreshLeft,
  Search,
  Sort,
  Upload,
} from '@element-plus/icons-vue'
import { useMediaQuery } from '@vueuse/core'
import { ElMessage, ElMessageBox, ElNotification } from 'element-plus'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { comicApi, comicCoverUrl, comicDownloadUrl, getComicLibraryRoots } from '~/apis/comic'
import { tagApi } from '~/apis/game'
import ComicMetadataDialog from '~/components/comic/ComicMetadataDialog.vue'
import ComicScrapeDialog from '~/components/comic/ComicScrapeDialog.vue'
import TagMatchDialog from '~/components/TagMatchDialog.vue'
import { useWsNotify } from '~/composables/useWsNotify'
import {
  comicDisplayName,
  comicLanguageLabel,
  comicLibraryName,
  comicScanMessage,
  fileNameOf,
  formatComicDate,
  formatFileSize,
  groupComicTags,
} from '~/utils/comic'
import { restoreMainScroll, savePageSnapshot, takePageSnapshot } from '~/utils/scrollRestore'

const SNAPSHOT_PAGE = 'comics-list'

interface ComicsListSnapshot {
  filters: {
    keyword: string
    full_text: boolean
    tags: number[]
    scraped: 'all' | 'scraped' | 'unscraped'
    order_by: string
    page: number
  }
  list: Comic[]
  total: number
  hasMore: boolean
  activeLibrary: string
  libraries: ComicLibrary[]
  comicTags: Tag[]
  librariesLoaded: boolean
}

const route = useRoute()
const router = useRouter()
const { on: onWs } = useWsNotify()
const isMobile = useMediaQuery('(max-width: 640px)')

const filters = reactive({
  keyword: '',
  full_text: false,
  tags: [] as number[],
  scraped: 'all' as 'all' | 'scraped' | 'unscraped',
  order_by: 'id desc',
  page: 1,
  page_size: 24,
})

const list = ref<Comic[]>([])
const brokenCovers = reactive(new Set<number>())
const total = ref(0)
const loading = ref(false)
const initialLoading = ref(true)
const hasMore = ref(false)
const loadMoreError = ref(false)
const importingAll = ref(false)
const loadAllPending = ref(false)
const showImportPath = ref(false)
const importPath = ref('')
const importingOne = ref(false)

// 分类（每个 manga_library 根目录）
const libraries = ref<ComicLibrary[]>([])
const librariesLoading = ref(true)
const librariesError = ref(false)
const activeLibrary = ref(typeof route.query.library === 'string' ? route.query.library : '')
const activeLibraryInfo = computed(() => libraries.value.find(lib => lib.path === activeLibrary.value) ?? null)
const activeLibraryName = computed(() => activeLibraryInfo.value?.name || comicLibraryName(activeLibrary.value))

const showDetail = ref(false)
const selected = ref<Comic | null>(null)
const showScrape = ref(false)
const scrapeComicId = ref<number | null>(null)
const showEditMeta = ref(false)
const showTagMatch = ref(false)
const matchTag = ref<Tag | null>(null)
const groupedTags = computed(() => groupComicTags(selected.value?.tags))
const comicTags = ref<Tag[]>([])
const comicTagGroups = computed(() => groupComicTags(comicTags.value))

async function loadComicTags() {
  try {
    const res = await tagApi.listByMedia('comic')
    comicTags.value = res.data?.list ?? []
  }
  catch {}
}

const scrapedOptions = [
  { label: '全部状态', value: 'all' },
  { label: '已刮削', value: 'scraped' },
  { label: '未刮削', value: 'unscraped' },
] as const

const orderOptions = [
  { label: '最新导入', value: 'id desc' },
  { label: '最早导入', value: 'id asc' },
  { label: '名称 A-Z', value: 'name asc' },
  { label: '名称 Z-A', value: 'name desc' },
  { label: '随机排序', value: 'random' },
] as const

const hasActiveFilters = computed(() => (
  !!filters.keyword.trim()
  || filters.full_text
  || filters.tags.length > 0
  || filters.scraped !== 'all'
  || filters.order_by !== 'id desc'
))

const sentinel = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | null = null
let listToken = 0
let appendInFlight = false
let librariesLoaded = false
let restoring = false
let offWs: (() => void) | undefined
let fallbackTimer: ReturnType<typeof setTimeout> | undefined

function scrollToTop() {
  document.querySelector('.mainRef')?.scrollTo({ top: 0, behavior: 'smooth' })
}

function scrapedParam() {
  if (filters.scraped === 'all')
    return null
  return filters.scraped === 'scraped'
}

async function loadLibraries() {
  if (!libraries.value.length)
    librariesLoading.value = true
  librariesError.value = false
  try {
    const res = await comicApi.libraries()
    libraries.value = res.data?.list ?? []
    librariesLoaded = true
  }
  catch {
    librariesError.value = true
  }
  finally {
    librariesLoading.value = false
  }
}

function openLibrary(library: ComicLibrary) {
  if (library.path === activeLibrary.value)
    return
  router.push({ path: '/comics', query: { ...route.query, library: library.path } })
}

function backToLibraries() {
  const query = { ...route.query }
  delete query.library
  router.push({ path: '/comics', query })
}

async function loadPage(reset: boolean) {
  if (!reset && (appendInFlight || loading.value || !hasMore.value))
    return

  if (reset) {
    listToken++
    filters.page = 1
    hasMore.value = true
    initialLoading.value = list.value.length === 0
  }
  const token = listToken
  const page = reset ? 1 : filters.page
  loading.value = true
  loadMoreError.value = false
  if (!reset)
    appendInFlight = true

  try {
    const res = await comicApi.search({
      keyword: filters.keyword.trim(),
      full_text: filters.full_text,
      tags: [...filters.tags],
      library: activeLibrary.value || undefined,
      scraped: scrapedParam(),
      page,
      page_size: filters.page_size,
      order_by: filters.order_by,
    })
    if (token !== listToken)
      return
    const rows = res.data?.list ?? []
    total.value = res.data?.total ?? rows.length
    if (reset) {
      list.value = rows
    }
    else {
      const existing = new Set(list.value.map(item => item.id))
      const fresh = rows.filter(item => !existing.has(item.id))
      list.value.push(...fresh)
      // 随机排序每次请求顺序不同，整页都是重复项时停止加载
      if (rows.length > 0 && fresh.length === 0) {
        filters.page = page + 1
        hasMore.value = false
        return
      }
    }
    filters.page = page + 1
    hasMore.value = rows.length > 0 && list.value.length < total.value
  }
  catch {
    if (token === listToken)
      loadMoreError.value = true
  }
  finally {
    appendInFlight = false
    if (token === listToken) {
      loading.value = false
      initialLoading.value = false
    }
  }
}

function searchNow() {
  scrollToTop()
  void loadPage(true)
}

function refresh() {
  if (!activeLibrary.value)
    return loadLibraries()
  void loadLibraries()
  return loadPage(true)
}

function resetFilters() {
  filters.keyword = ''
  filters.full_text = false
  filters.tags = []
  filters.scraped = 'all'
  filters.order_by = 'id desc'
  searchNow()
}

function setupObserver() {
  observer?.disconnect()
  observer = new IntersectionObserver((entries) => {
    if (entries[0]?.isIntersecting && hasMore.value && !loading.value)
      void loadPage(false)
  }, { rootMargin: '400px' })
  if (sentinel.value)
    observer.observe(sentinel.value)
}

function handleLoadEvent(data: any) {
  loadAllPending.value = false
  importingAll.value = false
  clearTimeout(fallbackTimer)
  ElNotification({
    title: data?.success ? '漫画库导入完成' : '漫画库导入失败',
    message: comicScanMessage(data?.message),
    type: data?.success ? 'success' : 'error',
    duration: 8000,
  })
  setTimeout(() => {
    void refresh()
    void loadLibraries()
    void loadComicTags()
    syncSelected()
  }, 500)
}

async function importAll() {
  if (importingAll.value || loadAllPending.value)
    return

  const roots = await getComicLibraryRoots()
  if (!roots.length) {
    try {
      await ElMessageBox.confirm(
        '尚未配置漫画库路径，请先在系统设置中添加 manga_library 路径。',
        '提示',
        { confirmButtonText: '前往设置', cancelButtonText: '取消', type: 'info' },
      )
      router.push('/policy')
    }
    catch {}
    return
  }

  try {
    await ElMessageBox.confirm(
      `将扫描以下根目录中的漫画文件（ZIP / CBZ / PDF）并导入：${roots.join('、')}。扫描会解析文件并生成封面，可能需要较长时间。`,
      '导入漫画库',
      { confirmButtonText: '开始导入', cancelButtonText: '取消', type: 'warning' },
    )
  }
  catch {
    return
  }

  importingAll.value = true
  try {
    const res = await comicApi.loadAll()
    loadAllPending.value = true
    fallbackTimer = setTimeout(() => {
      loadAllPending.value = false
      void refresh()
    }, 10 * 60 * 1000)
    ElNotification({
      title: '导入任务已开始',
      message: `共发现 ${res.data?.total ?? 0} 个漫画文件，可在任务中心查看进度。`,
      type: 'success',
      duration: 8000,
      onClick: () => router.push('/task'),
    })
  }
  catch {
    ElMessage.error('导入失败，请稍后重试')
  }
  finally {
    importingAll.value = false
  }
}

async function importOne() {
  const path = importPath.value.trim()
  if (!path) {
    ElMessage.warning('请输入漫画文件或目录的绝对路径')
    return
  }
  importingOne.value = true
  try {
    const res = await comicApi.load(path)
    const total = res.data?.total ?? 0
    ElMessage.success(total ? `已提交 ${total} 个漫画文件，正在后台扫描` : '扫描任务已提交')
    showImportPath.value = false
    importPath.value = ''
  }
  catch {
    ElMessage.error('导入失败，请检查路径')
  }
  finally {
    importingOne.value = false
  }
}

function openDetail(comic: Comic) {
  selected.value = comic
  showDetail.value = true
}

async function syncSelected() {
  if (!showDetail.value || !selected.value)
    return
  const id = selected.value.id
  try {
    const res = await comicApi.get(id)
    if (res.data && showDetail.value && selected.value?.id === id)
      selected.value = res.data
  }
  catch {}
}

async function reimport(comic: Comic) {
  if (!comic.path)
    return
  try {
    await ElMessageBox.confirm(
      `将重新扫描该压缩包并刷新封面/页数：\n${comic.path}`,
      '重新扫描',
      { confirmButtonText: '重新扫描', cancelButtonText: '取消', type: 'warning' },
    )
  }
  catch {
    return
  }

  try {
    await comicApi.load(comic.path)
    ElMessage.success('扫描任务已提交')
  }
  catch {
    ElMessage.error('扫描失败，请稍后重试')
  }
}

function openScrape(comic?: Comic | null) {
  scrapeComicId.value = comic?.id ?? null
  showScrape.value = true
}

async function onScraped(comicId: number) {
  await refresh()
  void loadComicTags()
  if (selected.value?.id === comicId)
    await syncSelected()
}

function openEditMeta() {
  if (!selected.value)
    return
  showEditMeta.value = true
}

function onMetadataSaved(comic: Comic) {
  selected.value = comic
  const index = list.value.findIndex(item => item.id === comic.id)
  if (index >= 0)
    list.value[index] = comic
}

function openTagMatch(tag: Tag) {
  matchTag.value = tag
  showTagMatch.value = true
}

function onTagMatched(tag: Pick<Tag, 'id' | 'ns' | 'key' | 'name' | 'intro'>) {
  const previousId = matchTag.value?.id
  const apply = (item: Tag) => {
    if (item.id === tag.id || (previousId && item.id === previousId))
      Object.assign(item, tag)
  }
  selected.value?.tags?.forEach(apply)
  for (const comic of list.value)
    comic.tags?.forEach(apply)
  comicTags.value.forEach(apply)
}

function readComic(comic: Comic) {
  router.push(`/comics/${comic.id}/read`)
}

function readPercent(comic: Comic) {
  if (!comic.page_count || !comic.last_read_at)
    return 0
  return Math.min(100, Math.round(((comic.last_read_page + 1) / comic.page_count) * 100))
}

function readLabel(comic: Comic) {
  return comic.last_read_at ? `继续阅读 · P${comic.last_read_page + 1}` : '开始阅读'
}

function downloadComic(comic: Comic) {
  window.open(comicDownloadUrl(comic.id), '_blank')
}

async function restoreSnapshot(state: ComicsListSnapshot) {
  restoring = true
  filters.keyword = state.filters.keyword
  filters.full_text = state.filters.full_text
  filters.tags = [...state.filters.tags]
  filters.scraped = state.filters.scraped
  filters.order_by = state.filters.order_by
  filters.page = state.filters.page
  list.value = [...state.list]
  total.value = state.total
  hasMore.value = state.hasMore
  activeLibrary.value = state.activeLibrary
  libraries.value = [...state.libraries]
  librariesLoaded = state.librariesLoaded
  librariesLoading.value = false
  librariesError.value = false
  comicTags.value = [...state.comicTags]
  initialLoading.value = false
  loading.value = false
  loadMoreError.value = false
  // 等待筛选 watcher 执行完，避免恢复状态时触发重新搜索
  await nextTick()
  restoring = false
  if (!librariesLoaded)
    void loadLibraries()
  if (!comicTags.value.length)
    void loadComicTags()
}

onMounted(async () => {
  const snapshot = takePageSnapshot<ComicsListSnapshot>(SNAPSHOT_PAGE, route.fullPath)
  if (snapshot) {
    await restoreSnapshot(snapshot.state)
    await nextTick()
    restoreMainScroll(snapshot.scrollTop)
  }
  else {
    void loadComicTags()
    await Promise.all([
      loadLibraries(),
      activeLibrary.value ? loadPage(true) : Promise.resolve(),
    ])
    await nextTick()
  }
  setupObserver()
  offWs = onWs(({ event, data }) => {
    if (event === 'comic:load') {
      handleLoadEvent(data)
    }
    else if (event === 'comic:scrap') {
      setTimeout(() => {
        void refresh()
        void loadComicTags()
        syncSelected()
      }, 500)
    }
  })
})

watch(
  () => [filters.scraped, filters.order_by, filters.full_text, [...filters.tags]],
  () => {
    if (!restoring && !initialLoading.value && activeLibrary.value)
      searchNow()
  },
)

onBeforeRouteLeave((_to, from) => {
  if (initialLoading.value)
    return
  savePageSnapshot<ComicsListSnapshot>(SNAPSHOT_PAGE, from.fullPath, {
    filters: {
      keyword: filters.keyword,
      full_text: filters.full_text,
      tags: [...filters.tags],
      scraped: filters.scraped,
      order_by: filters.order_by,
      page: filters.page,
    },
    list: [...list.value],
    total: total.value,
    hasMore: hasMore.value,
    activeLibrary: activeLibrary.value,
    libraries: [...libraries.value],
    comicTags: [...comicTags.value],
    librariesLoaded,
  })
})

watch(() => route.query.library, (value) => {
  const next = typeof value === 'string' ? value : ''
  if (next === activeLibrary.value)
    return
  activeLibrary.value = next
  scrollToTop()
  if (next) {
    searchNow()
    void nextTick(() => setupObserver())
  }
  else {
    void loadLibraries()
  }
})

onBeforeUnmount(() => {
  observer?.disconnect()
  clearTimeout(fallbackTimer)
  offWs?.()
})
</script>

<template>
  <div class="mx-auto max-w-[1600px] px-4 py-6 lg:px-8 sm:px-6">
    <!-- 标题与操作 -->
    <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0 flex items-center gap-3">
        <el-button
          v-if="activeLibrary"
          :icon="ArrowLeft"
          circle
          aria-label="返回分类"
          title="返回分类"
          @click="backToLibraries"
        />
        <div v-else class="comic-gradient h-11 w-11 flex shrink-0 items-center justify-center rounded-2xl text-text shadow-lg shadow-primary/20">
          <el-icon :size="22">
            <Notebook />
          </el-icon>
        </div>
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <h1 class="truncate text-2xl text-main font-extrabold tracking-tight">
              {{ activeLibrary ? activeLibraryName : '漫画库' }}
            </h1>
            <span class="shrink-0 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs text-primary font-semibold">
              {{ activeLibrary ? total : libraries.length }}
            </span>
          </div>
          <p class="mt-0.5 truncate text-xs text-muted" :title="activeLibrary || undefined">
            {{ activeLibrary ? activeLibrary : '按仓库分类浏览漫画' }}
          </p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <el-button :icon="MagicStick" @click="openScrape()">
          刮削
        </el-button>
        <el-button :icon="FolderAdd" @click="showImportPath = true">
          导入单个
        </el-button>
        <el-button type="primary" :icon="Upload" :loading="importingAll || loadAllPending" @click="importAll">
          {{ loadAllPending ? '导入中…' : '导入全部' }}
        </el-button>
        <el-button :icon="Refresh" circle :loading="activeLibrary ? loading : librariesLoading" @click="refresh" />
      </div>
    </div>

    <!-- 分类首页 -->
    <template v-if="!activeLibrary">
      <div
        v-if="librariesLoading"
        class="grid grid-cols-2 gap-4 lg:grid-cols-4 md:grid-cols-3 xl:grid-cols-5 sm:gap-5"
      >
        <div v-for="i in 8" :key="i" class="overflow-hidden border border-base rounded-2xl bg-card shadow-sm">
          <div class="aspect-[4/3] w-full animate-pulse from-input to-strong/60 bg-gradient-to-br" />
          <div class="p-3 space-y-2">
            <div class="h-4 w-2/3 animate-pulse rounded bg-input" />
            <div class="h-3 w-full animate-pulse rounded bg-input" />
          </div>
        </div>
      </div>

      <div
        v-else-if="librariesError"
        class="flex flex-col items-center border border-base rounded-2xl from-card to-page bg-gradient-to-b px-6 py-16 text-center"
      >
        <h3 class="mb-2 text-lg text-main font-semibold">
          分类加载失败
        </h3>
        <p class="mb-6 text-sm text-muted">
          请确认后端服务可用后重试
        </p>
        <el-button :icon="Refresh" @click="loadLibraries">
          重试
        </el-button>
      </div>

      <div
        v-else-if="!libraries.length"
        class="flex flex-col items-center border border-base rounded-2xl from-card to-page bg-gradient-to-b px-6 py-16 text-center"
      >
        <div class="mb-5 h-20 w-20 flex items-center justify-center rounded-2xl bg-primary/10 text-primary shadow-inner">
          <el-icon :size="34">
            <FolderOpened />
          </el-icon>
        </div>
        <h3 class="mb-2 text-lg text-main font-semibold">
          还没有配置漫画分类
        </h3>
        <p class="mb-6 text-sm text-muted">
          在系统设置中添加 manga_library 路径，每个路径就是一个大分类（如杂志、画集）
        </p>
        <div class="flex flex-wrap items-center justify-center gap-2">
          <el-button :icon="FolderOpened" @click="router.push('/policy')">
            配置漫画库
          </el-button>
          <el-button type="primary" :icon="Upload" :loading="importingAll || loadAllPending" @click="importAll">
            导入全部
          </el-button>
        </div>
      </div>

      <div
        v-else
        class="grid grid-cols-2 gap-4 lg:grid-cols-4 md:grid-cols-3 xl:grid-cols-5 sm:gap-5"
      >
        <button
          v-for="library in libraries"
          :key="library.path"
          type="button"
          class="group overflow-hidden border border-base rounded-2xl bg-card text-left shadow-sm transition-all duration-200 hover:border-primary/30 hover:shadow-lg hover:-translate-y-0.5"
          :title="library.path"
          @click="openLibrary(library)"
        >
          <div class="relative aspect-[4/3] w-full overflow-hidden bg-input">
            <div v-if="library.cover_ids.length" class="grid grid-cols-2 grid-rows-2 h-full w-full gap-0.5">
              <div v-for="slot in 4" :key="slot" class="h-full w-full overflow-hidden bg-page/60">
                <el-image
                  v-if="library.cover_ids[slot - 1]"
                  :src="comicCoverUrl(library.cover_ids[slot - 1]!)"
                  fit="cover"
                  lazy
                  class="h-full w-full transition-transform duration-300 group-hover:scale-105"
                >
                  <template #error>
                    <div class="h-full w-full flex items-center justify-center text-faint">
                      <el-icon :size="18">
                        <Folder />
                      </el-icon>
                    </div>
                  </template>
                </el-image>
                <div v-else class="h-full w-full flex items-center justify-center text-faint">
                  <el-icon :size="18">
                    <Folder />
                  </el-icon>
                </div>
              </div>
            </div>
            <div v-else class="h-full w-full flex flex-col items-center justify-center gap-2 text-faint">
              <el-icon :size="40">
                <Folder />
              </el-icon>
              <span class="text-xs">空分类</span>
            </div>
            <span class="absolute right-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] text-white font-medium backdrop-blur-sm">
              {{ library.comic_count }} 部
            </span>
          </div>
          <div class="p-3">
            <h3 class="truncate text-sm text-main font-semibold transition-colors group-hover:text-primary" :title="library.name">
              {{ library.name }}
            </h3>
            <p class="mt-1 truncate text-[11px] text-muted font-mono" :title="library.path">
              {{ library.path }}
            </p>
          </div>
        </button>
      </div>
    </template>

    <!-- 分类详情 -->
    <template v-else>
      <!-- 筛选 -->
      <div class="z-30 mb-6 border border-base rounded-2xl bg-card shadow-sm md:sticky md:top-0">
        <div class="flex flex-wrap items-center gap-2 p-3 sm:p-4">
          <el-input
            v-model="filters.keyword"
            clearable
            placeholder="漫画标题 / 别名"
            class="min-w-0 flex-1 basis-full sm:basis-64"
            :prefix-icon="Search"
            @keyup.enter="searchNow"
            @clear="searchNow"
          >
            <template #append>
              <el-button :icon="Search" @click="searchNow">
                搜索
              </el-button>
            </template>
          </el-input>

          <el-select
            v-model="filters.tags"
            class="w-44"
            size="default"

            clearable filterable collapse-tags collapse-tags-tooltip multiple
            placeholder="标签筛选"
          >
            <template #prefix>
              <el-icon><PriceTag /></el-icon>
            </template>
            <el-option-group v-for="group in comicTagGroups" :key="group.ns" :label="group.ns">
              <el-option v-for="tag in group.tags" :key="tag.id" :label="tag.name" :value="tag.id" />
            </el-option-group>
          </el-select>

          <el-select v-model="filters.scraped" class="w-32" size="default">
            <el-option v-for="option in scrapedOptions" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>

          <el-select v-model="filters.order_by" class="w-32" size="default">
            <template #prefix>
              <el-icon><Sort /></el-icon>
            </template>
            <el-option v-for="option in orderOptions" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>

          <el-switch v-model="filters.full_text" active-text="搜索简介" />

          <el-button v-if="hasActiveFilters" text size="small" :icon="RefreshLeft" class="sm:ml-auto" @click="resetFilters">
            清除筛选
          </el-button>
        </div>
      </div>

      <!-- 首屏骨架 -->
      <div
        v-if="initialLoading"
        class="grid grid-cols-2 gap-4 lg:grid-cols-4 md:grid-cols-3 xl:grid-cols-5 sm:gap-5"
      >
        <div v-for="i in 10" :key="i" class="overflow-hidden border border-base rounded-2xl bg-card shadow-sm">
          <div class="aspect-[3/4] w-full animate-pulse from-input to-strong/60 bg-gradient-to-br" />
          <div class="p-3 space-y-2">
            <div class="h-4 w-full animate-pulse rounded bg-input" />
            <div class="h-3 w-2/3 animate-pulse rounded bg-input" />
          </div>
        </div>
      </div>

      <!-- 空状态 -->
      <div
        v-else-if="!list.length"
        class="flex flex-col items-center border border-base rounded-2xl from-card to-page bg-gradient-to-b px-6 py-16 text-center"
      >
        <div class="mb-5 h-20 w-20 flex items-center justify-center rounded-2xl bg-primary/10 text-primary shadow-inner">
          <el-icon :size="34">
            <Notebook />
          </el-icon>
        </div>
        <h3 class="mb-2 text-lg text-main font-semibold">
          {{ hasActiveFilters ? '没有找到相关漫画' : '该分类暂无漫画' }}
        </h3>
        <p class="mb-6 text-sm text-muted">
          {{ hasActiveFilters ? '尝试切换筛选条件或更换关键词' : '把压缩包放到该分类目录后重新导入，或使用「导入单个」添加' }}
        </p>
        <div class="flex flex-wrap items-center justify-center gap-2">
          <el-button v-if="hasActiveFilters" :icon="RefreshLeft" @click="resetFilters">
            清空筛选
          </el-button>
          <el-button v-else :icon="ArrowLeft" @click="backToLibraries">
            返回分类
          </el-button>
          <el-button type="primary" :icon="Upload" :loading="importingAll || loadAllPending" @click="importAll">
            导入全部
          </el-button>
        </div>
      </div>

      <!-- 漫画网格 -->
      <div
        v-else
        class="grid grid-cols-2 gap-4 lg:grid-cols-4 md:grid-cols-3 xl:grid-cols-5 sm:gap-5"
      >
        <button
          v-for="comic in list"
          :key="comic.id"
          type="button"
          class="group comic-card overflow-hidden border border-base rounded-2xl bg-card text-left shadow-sm transition-[transform,box-shadow,border-color] duration-200 hover:border-primary/30 hover:shadow-lg hover:-translate-y-0.5"
          @click="openDetail(comic)"
        >
          <div class="relative aspect-[3/4] w-full overflow-hidden bg-input">
            <img
              v-if="comic.cover && !brokenCovers.has(comic.id)"
              :src="comicCoverUrl(comic.id)"
              :alt="comicDisplayName(comic)"
              loading="lazy"
              decoding="async"
              class="block h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              @error="brokenCovers.add(comic.id)"
            >
            <div v-else class="h-full w-full flex flex-col items-center justify-center gap-1 text-faint">
              <el-icon :size="26">
                <Notebook />
              </el-icon>
              <span class="text-[10px]">无封面</span>
            </div>

            <span
              class="absolute left-2 top-2 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
              :class="comic.scraped ? 'bg-success/90 text-white' : 'bg-amber-500/90 text-white'"
            >
              {{ comic.scraped ? '已刮削' : '未刮削' }}
            </span>
            <span class="absolute right-2 top-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] text-white font-medium">
              {{ comic.page_count }} 页
            </span>
            <div class="absolute inset-x-0 bottom-0 from-black/70 to-transparent bg-gradient-to-t px-2 pb-1.5 pt-8">
              <span class="rounded bg-black/45 px-1.5 py-0.5 text-[10px] text-white font-medium">
                {{ comic.format?.toUpperCase() || 'ZIP' }}
              </span>
            </div>

            <!-- 悬停阅读 -->
            <div class="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity duration-200 group-hover:pointer-events-auto group-hover:opacity-100">
              <span
                role="button"
                tabindex="0"
                class="inline-flex items-center gap-1.5 rounded-full from-primary to-hover bg-gradient-to-r px-3 py-1.5 text-xs text-text font-semibold shadow-lg shadow-primary/30"
                @click.stop="readComic(comic)"
                @keydown.enter.stop="readComic(comic)"
              >
                <el-icon :size="14">
                  <Reading />
                </el-icon>
                {{ readLabel(comic) }}
              </span>
            </div>

            <!-- 阅读进度 -->
            <div v-if="readPercent(comic) > 0" class="absolute inset-x-0 bottom-0 h-1 bg-black/45">
              <div class="h-full bg-primary" :style="{ width: `${readPercent(comic)}%` }" />
            </div>
          </div>

          <div class="p-3">
            <h3 class="line-clamp-2 min-h-10 text-sm text-main font-semibold leading-tight" :title="comicDisplayName(comic)">
              {{ comicDisplayName(comic) }}
            </h3>
            <div class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted">
              <span v-if="comicLanguageLabel(comic.language)">{{ comicLanguageLabel(comic.language) }}</span>
              <span v-if="comic.size">{{ formatFileSize(comic.size) }}</span>
              <span v-if="readPercent(comic) > 0" class="text-primary">已读 {{ readPercent(comic) }}%</span>
            </div>
            <div class="mt-2 flex items-center justify-between gap-2 border-t border-base pt-2">
              <span class="min-w-0 truncate text-[10px] text-muted" :title="comic.file_name">
                {{ fileNameOf(comic.file_name) }}
              </span>
              <span class="flex shrink-0 items-center gap-1">
                <span
                  class="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary font-medium transition-colors hover:bg-primary/15"
                  @click.stop="readComic(comic)"
                >
                  阅读
                </span>
                <span
                  class="rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors"
                  :class="comic.scraped ? 'text-muted hover:bg-input hover:text-main' : 'bg-primary/10 text-primary'"
                  @click.stop="openScrape(comic)"
                >
                  {{ comic.scraped ? '重新刮削' : '去刮削' }}
                </span>
              </span>
            </div>
          </div>
        </button>
      </div>

      <!-- 底部加载 -->
      <div ref="sentinel" class="mt-10 flex flex-col items-center justify-center gap-3 py-6">
        <div v-if="loading && !initialLoading" class="flex items-center gap-2 text-sm text-muted">
          <el-icon class="is-loading" :size="16">
            <Loading />
          </el-icon>
          加载更多漫画…
        </div>
        <el-button v-else-if="loadMoreError" :icon="Refresh" @click="loadPage(false)">
          加载失败，点击重试
        </el-button>
        <el-button v-else-if="hasMore && list.length" @click="loadPage(false)">
          加载更多
        </el-button>
        <div v-else-if="list.length" class="flex items-center gap-4 text-xs text-muted tracking-[0.2em] uppercase">
          <span class="h-px w-14 from-transparent to-strong bg-gradient-to-r" />
          <span>已到底部</span>
          <span class="h-px w-14 from-transparent to-strong bg-gradient-to-l" />
        </div>
      </div>
    </template>

    <!-- 详情抽屉 -->
    <el-drawer v-model="showDetail" :size="isMobile ? '100%' : '560px'" :with-header="false">
      <div v-if="selected" class="h-full flex flex-col text-left">
        <div class="flex items-start gap-3 border-b border-base pb-4">
          <div class="h-28 w-20 shrink-0 overflow-hidden border border-base rounded-xl bg-input">
            <el-image v-if="selected.cover" :src="comicCoverUrl(selected.id)" fit="cover" class="h-full w-full">
              <template #error>
                <div class="h-full w-full flex items-center justify-center text-faint">
                  <el-icon :size="22">
                    <Notebook />
                  </el-icon>
                </div>
              </template>
            </el-image>
            <div v-else class="h-full w-full flex items-center justify-center text-faint">
              <el-icon :size="22">
                <Notebook />
              </el-icon>
            </div>
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <span
                class="rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                :class="selected.scraped ? 'bg-success/10 text-success' : 'bg-amber-500/10 text-amber-500'"
              >
                {{ selected.scraped ? '已刮削' : '未刮削' }}
              </span>
              <span v-if="selected.rel_ids?.length" class="rounded-md bg-page px-1.5 py-0.5 text-[10px] text-muted">
                {{ selected.rel_ids.join(' / ') }}
              </span>
              <span v-if="selected.language" class="rounded-md bg-primary/8 px-1.5 py-0.5 text-[10px] text-primary">
                {{ comicLanguageLabel(selected.language) }}
              </span>
            </div>
            <h2 class="mt-1.5 break-words text-lg text-main font-bold leading-snug">
              {{ comicDisplayName(selected) }}
            </h2>
            <p v-if="selected.alias?.length" class="mt-1 break-words text-[11px] text-muted">
              别名：{{ selected.alias.join(' / ') }}
            </p>
          </div>
          <el-button link :icon="Close" aria-label="关闭" @click="showDetail = false" />
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto py-4 space-y-5">
          <!-- 元信息 -->
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div class="rounded-xl bg-page/60 p-2.5">
              <span class="block text-[10px] text-muted">页数</span>
              <span class="block text-main font-medium">{{ selected.page_count }} 页</span>
            </div>
            <div class="rounded-xl bg-page/60 p-2.5">
              <span class="block text-[10px] text-muted">格式 / 大小</span>
              <span class="block truncate text-main font-medium">
                {{ selected.format?.toUpperCase() || '-' }} · {{ formatFileSize(selected.size) || '-' }}
              </span>
            </div>
            <div class="rounded-xl bg-page/60 p-2.5">
              <span class="block text-[10px] text-muted">类型</span>
              <span class="block truncate text-main font-medium">{{ selected.type || '-' }}</span>
            </div>
            <div class="rounded-xl bg-page/60 p-2.5">
              <span class="block text-[10px] text-muted">分类</span>
              <span
                class="block truncate text-main font-medium"
                :title="selected.library_path || activeLibrary"
              >
                {{ comicLibraryName(selected.library_path || activeLibrary) }}
              </span>
            </div>
            <div class="rounded-xl bg-page/60 p-2.5">
              <span class="block text-[10px] text-muted">发售日期</span>
              <span class="block truncate text-main font-medium">{{ formatComicDate(selected.issue_date) || '-' }}</span>
            </div>
            <div class="rounded-xl bg-page/60 p-2.5">
              <span class="block text-[10px] text-muted">评分</span>
              <span class="block text-main font-medium">{{ selected.rating ? selected.rating.toFixed(2) : '-' }}</span>
            </div>
            <div class="rounded-xl bg-page/60 p-2.5">
              <span class="block text-[10px] text-muted">收藏</span>
              <span class="block text-main font-medium">{{ selected.favorites || '-' }}</span>
            </div>
            <div v-if="selected.series" class="col-span-2 rounded-xl bg-page/60 p-2.5">
              <span class="block text-[10px] text-muted">系列</span>
              <span class="block text-main font-medium">{{ selected.series }}</span>
            </div>
            <div v-if="selected.last_read_at" class="col-span-2 rounded-xl bg-page/60 p-2.5">
              <div class="flex items-center justify-between text-[10px]">
                <span class="text-muted">阅读进度</span>
                <span class="text-primary font-medium">{{ readPercent(selected) }}%</span>
              </div>
              <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-input">
                <div class="h-full rounded-full bg-primary" :style="{ width: `${readPercent(selected)}%` }" />
              </div>
              <p class="mt-1 text-[10px] text-muted">
                上次读到第 {{ selected.last_read_page + 1 }} / {{ selected.page_count }} 页
              </p>
            </div>
            <div v-if="selected.scraped_at" class="col-span-2 flex items-center gap-1.5 rounded-xl bg-page/60 p-2.5">
              <el-icon :size="12" class="text-muted">
                <Calendar />
              </el-icon>
              <span class="text-[10px] text-muted">刮削于</span>
              <span class="text-main font-medium">{{ new Date(selected.scraped_at).toLocaleString() }}</span>
            </div>
          </div>

          <!-- 简介 -->
          <div v-if="selected.story">
            <div class="mb-2 flex items-center gap-2">
              <div class="h-6 w-6 flex items-center justify-center rounded-lg bg-primary/10 text-primary">
                <el-icon :size="13">
                  <Collection />
                </el-icon>
              </div>
              <span class="text-xs text-main font-semibold">简介</span>
            </div>
            <p class="rounded-xl bg-page/50 p-3 text-sm text-main leading-relaxed" v-html="selected.story" />
          </div>

          <!-- 标签 -->
          <div v-if="groupedTags.length">
            <div class="mb-2 flex items-center gap-2">
              <div class="h-6 w-6 flex items-center justify-center rounded-lg bg-input text-muted">
                <el-icon :size="13">
                  <Collection />
                </el-icon>
              </div>
              <span class="text-xs text-main font-semibold">标签</span>
            </div>
            <div class="space-y-3">
              <div v-for="group in groupedTags" :key="group.ns">
                <div class="mb-1.5 flex items-center gap-2">
                  <span class="rounded-md bg-primary/8 px-1.5 py-0.5 text-[10px] text-primary font-medium">{{ group.ns }}</span>
                  <span class="h-px flex-1 bg-input" />
                </div>
                <div class="flex flex-wrap gap-1.5">
                  <span
                    v-for="tag in group.tags"
                    :key="tag.id || tag.name"
                    class="group inline-flex items-center gap-1 rounded-lg bg-page/70 px-2 py-1 text-[11px] text-main"
                  >
                    {{ tag.name }}
                    <el-icon
                      :size="12"
                      class="cursor-pointer text-muted transition hover:text-primary"
                      title="重新分配标签"
                      @click.stop="openTagMatch(tag)"
                    >
                      <Link />
                    </el-icon>
                  </span>
                </div>
              </div>
            </div>
          </div>

          <!-- 链接 -->
          <div v-if="selected.links?.length">
            <div class="mb-2 flex items-center gap-2">
              <div class="h-6 w-6 flex items-center justify-center rounded-lg bg-input text-muted">
                <el-icon :size="13">
                  <Link />
                </el-icon>
              </div>
              <span class="text-xs text-main font-semibold">相关链接</span>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <a
                v-for="link in selected.links"
                :key="link.url"
                :href="link.url"
                target="_blank"
                rel="noopener noreferrer"
                class="rounded-lg bg-page/70 px-2 py-1 text-[11px] text-primary hover:bg-primary/10"
              >
                {{ link.name || link.url }}
              </a>
            </div>
          </div>

          <!-- 本地文件 -->
          <div>
            <div class="mb-2 flex items-center gap-2">
              <div class="h-6 w-6 flex items-center justify-center rounded-lg bg-input text-muted">
                <el-icon :size="13">
                  <FolderOpened />
                </el-icon>
              </div>
              <span class="text-xs text-main font-semibold">本地文件</span>
            </div>
            <div class="rounded-xl bg-page/50 p-3 text-[11px] space-y-1.5">
              <p class="break-all text-main font-mono">
                {{ selected.path || '未知路径' }}
              </p>
              <p class="text-muted">
                文件：{{ selected.file_name || '-' }}
              </p>
              <p class="text-muted">
                修改时间：{{ selected.mod_time ? new Date(selected.mod_time).toLocaleString() : '-' }}
              </p>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 border-t border-base pt-4">
          <el-button type="primary" :icon="Reading" @click="readComic(selected)">
            {{ selected.last_read_at ? '继续阅读' : '开始阅读' }}
          </el-button>
          <el-button :icon="MagicStick" @click="openScrape(selected)">
            {{ selected.scraped ? '重新刮削' : '刮削此漫画' }}
          </el-button>
          <el-button :icon="Edit" @click="openEditMeta">
            编辑元数据
          </el-button>
          <el-button :icon="Download" @click="downloadComic(selected)">
            下载原文件
          </el-button>
          <el-button :icon="Refresh" @click="reimport(selected)">
            重新扫描
          </el-button>
          <el-button class="ml-auto" text @click="showDetail = false">
            关闭
          </el-button>
        </div>
      </div>
    </el-drawer>

    <!-- 导入单个 -->
    <el-dialog v-model="showImportPath" title="导入单个漫画" width="min(480px, 92vw)">
      <p class="mb-3 text-xs text-muted">
        输入压缩包（ZIP / CBZ）、PDF 文件或目录的绝对路径。若为目录，会递归扫描其子目录中的压缩包与 PDF。
      </p>
      <el-input
        v-model="importPath"
        placeholder="/path/to/comic.zip 或 /path/to/comic.pdf"
        clearable
        :prefix-icon="FolderOpened"
        @keyup.enter="importOne"
      />
      <template #footer>
        <el-button @click="showImportPath = false">
          取消
        </el-button>
        <el-button type="primary" :loading="importingOne" @click="importOne">
          开始导入
        </el-button>
      </template>
    </el-dialog>

    <!-- 刮削弹窗 -->
    <ComicScrapeDialog
      v-if="showScrape"
      v-model="showScrape"
      :comic-id="scrapeComicId"
      @scraped="onScraped"
    />

    <!-- 编辑元数据弹窗 -->
    <ComicMetadataDialog
      v-if="showEditMeta && selected"
      v-model="showEditMeta"
      :comic="selected"
      @saved="onMetadataSaved"
    />

    <!-- 标签重新分配（匹配 ETag） -->
    <TagMatchDialog v-model:visible="showTagMatch" :tag="matchTag" @matched="onTagMatched" />
  </div>
</template>

<style scoped>
.comic-gradient {
  background-image: linear-gradient(135deg, rgba(var(--c-primary), 1), rgba(var(--c-primary-hover), 1));
}

.comic-card {
  /* 跳过视口外卡片的渲染与布局，长列表滚动更流畅 */
  content-visibility: auto;
  contain-intrinsic-size: auto 420px;
}
</style>
