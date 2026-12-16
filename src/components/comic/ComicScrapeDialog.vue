<script setup lang="ts">
import type { Comic, ScraperGetRespItem } from '~/types'
import {
  Check,
  DataAnalysis,
  Delete,
  Link,
  MagicStick,
  Refresh,
  Search,
  Upload,
} from '@element-plus/icons-vue'
import { useMediaQuery } from '@vueuse/core'
import { ElMessage, ElMessageBox, ElNotification } from 'element-plus'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { comicApi, comicCoverUrl, getComicLibraryRoots } from '~/apis/comic'
import { useWsNotify } from '~/composables/useWsNotify'
import {
  comicDisplayName,
  comicScanMessage,
  comicSearchKeyword,
  fileNameOf,
  formatFileSize,
} from '~/utils/comic'
import { imageUrl } from '~/utils/image'

const props = defineProps<{
  comicId?: number | null
}>()
const emit = defineEmits<{
  (e: 'scraped', comicId: number): void
}>()
const visible = defineModel<boolean>({ default: false })

const router = useRouter()
const { onEvent } = useWsNotify()
const isMobile = useMediaQuery('(max-width: 768px)')

const COMIC_SCRAPERS = [
  { label: '全部源', value: 'all' },
  { label: 'DLsite', value: 'dlsite' },
  { label: 'E-Hentai', value: 'ehentai' },
  { label: 'Hitomi', value: 'hitomi' },
  { label: 'nhentai', value: 'nhentai' },
] as const

const ALL_SOURCE_NAMES = ['dlsite', 'ehentai', 'hitomi', 'nhentai']

// --- 左侧：待刮削漫画 ---
const targets = ref<Comic[]>([])
const targetsKeyword = ref('')
const onlyUnscraped = ref(true)
const targetsLoading = ref(false)
const targetsTotal = ref(0)

// --- 中间：刮削源搜索 ---
const search = reactive({
  name: 'all',
  keyword: '',
  page: 1,
})
const resultsMap = ref(new Map<string, ScraperGetRespItem[]>())
const resultSources = ref<string[]>([])
const activeSource = ref('')
const searchLoading = ref(false)
const searchProgress = ref(0)
const searchRid = ref('')
// 本次搜索提交时的关键词/页码快照，用于过滤乱序返回的结果
const activeSearch = reactive({ keyword: '', page: 1 })
let searchToken = 0
let searchFallback: ReturnType<typeof setTimeout> | undefined
let searchPoll: ReturnType<typeof setInterval> | undefined
let pendingSources = new Set<string>()

// --- 右侧：刮削队列 ---
const selectedTarget = ref<Comic | null>(null)
const queue = ref<ScraperGetRespItem[]>([])
const mergeSubmitting = ref(false)
const mergeTaskId = ref(0)
const mergeProgress = ref(0)
let mergeFallback: ReturnType<typeof setTimeout> | undefined

// --- 导入 ---
const importingAll = ref(false)
const loadAllPending = ref(false)
let loadFallback: ReturnType<typeof setTimeout> | undefined

let offSearch: (() => void) | undefined
let offScrap: (() => void) | undefined
let offScraping: (() => void) | undefined
let offLoad: (() => void) | undefined

const currentResults = computed(() => (
  activeSource.value ? resultsMap.value.get(activeSource.value) ?? [] : []
))

const totalResults = computed(() => {
  let count = 0
  for (const items of resultsMap.value.values())
    count += items.length
  return count
})

const hasLibraryConfigured = ref(true)

function sourceLabel(source: string) {
  return COMIC_SCRAPERS.find(item => item.value === source)?.label ?? source.toUpperCase()
}

async function loadTargets() {
  targetsLoading.value = true
  try {
    const res = await comicApi.search({
      keyword: targetsKeyword.value.trim(),
      scraped: onlyUnscraped.value ? false : null,
      page: 1,
      page_size: 100,
      order_by: 'id asc',
    })
    const rows = res.data?.list ?? []
    targets.value = rows
    targetsTotal.value = res.data?.total ?? rows.length
  }
  catch {
    ElMessage.error('漫画列表加载失败')
  }
  finally {
    targetsLoading.value = false
  }
}

async function selectTarget(comic: Comic) {
  if (selectedTarget.value?.id === comic.id)
    return
  selectedTarget.value = comic
  queue.value = []
  activeSource.value = ''
  search.keyword = comicSearchKeyword(comic)
  search.page = 1
  await doSearch()
}

function stopSearchPolling() {
  if (searchPoll) {
    clearInterval(searchPoll)
    searchPoll = undefined
  }
}

function clearSearchResults() {
  resultsMap.value.clear()
  resultSources.value = []
  activeSource.value = ''
  searchProgress.value = 0
  searchLoading.value = false
  searchRid.value = ''
  pendingSources = new Set<string>()
  clearTimeout(searchFallback)
  stopSearchPolling()
}

function expectedSources() {
  return search.name === 'all' ? ALL_SOURCE_NAMES : [search.name]
}

async function doSearch() {
  const keyword = search.keyword.trim()
  if (!keyword) {
    ElMessage.warning('请输入搜索关键词')
    return
  }

  const token = ++searchToken
  clearSearchResults()
  pendingSources = new Set(expectedSources())
  activeSearch.keyword = keyword
  activeSearch.page = search.page
  searchLoading.value = true
  searchProgress.value = 0

  try {
    const res = await comicApi.scraperSearch({
      name: search.name,
      keyword,
      page: search.page,
      request_id: '',
    })
    if (token !== searchToken)
      return
    searchRid.value = res.data ?? ''
    // 部分事件可能在响应返回前到达，这里主动拉取一次兜底；WS 异常时轮询推进
    if (searchRid.value) {
      const rid = searchRid.value
      void fetchResults(rid)
      stopSearchPolling()
      searchPoll = setInterval(() => {
        if (token !== searchToken || !searchLoading.value) {
          stopSearchPolling()
          return
        }
        void fetchResults(rid)
      }, 3000)
    }
  }
  catch {
    if (token === searchToken) {
      searchLoading.value = false
      ElMessage.error('搜索请求失败')
    }
    return
  }

  clearTimeout(searchFallback)
  searchFallback = setTimeout(() => {
    if (token === searchToken && searchLoading.value) {
      searchLoading.value = false
      if (!totalResults.value)
        ElMessage.warning('搜索超时，请稍后重试')
    }
  }, 45000)
}

function finishSource(sourceName: string) {
  if (pendingSources.has(sourceName))
    pendingSources.delete(sourceName)
  const total = expectedSources().length || 1
  searchProgress.value = Math.round((total - pendingSources.size) / total * 100)
  if (pendingSources.size === 0 && searchLoading.value) {
    searchLoading.value = false
    clearTimeout(searchFallback)
    stopSearchPolling()
  }
}

async function fetchResults(rid: string) {
  try {
    const res = await comicApi.scraperGet(rid)
    const data = res.data
    if (!data || Array.isArray(data))
      return
    // 只接收当前关键词/页码的结果，忽略过期的搜索任务
    const suffix = ` - ${activeSearch.keyword} - ${activeSearch.page}`
    for (const [key, items] of Object.entries(data)) {
      if (!key.endsWith(suffix))
        continue
      const source = key.split(' - ')[0] || 'unknown'
      const merged = [...(resultsMap.value.get(source) ?? [])]
      for (const item of items) {
        if (!merged.some(existing => existing.url === item.url))
          merged.push(item)
      }
      resultsMap.value.set(source, merged)
      if (!resultSources.value.includes(source))
        resultSources.value.push(source)
      // WebSocket 不可用时，也能通过轮询结果推进进度
      finishSource(source)
    }
    if (!activeSource.value && resultSources.value.length)
      activeSource.value = resultSources.value[0]!
  }
  catch {}
}

function toggleSelect(item: ScraperGetRespItem) {
  const index = queue.value.findIndex(row => row.url === item.url)
  if (index >= 0)
    queue.value.splice(index, 1)
  else
    queue.value.push(item)
}

function queueIndex(item: ScraperGetRespItem) {
  return queue.value.findIndex(row => row.url === item.url)
}

function isSelected(item: ScraperGetRespItem) {
  return queueIndex(item) >= 0
}

async function submitMerge() {
  const target = selectedTarget.value
  if (!target || !queue.value.length || mergeSubmitting.value)
    return

  mergeSubmitting.value = true
  mergeProgress.value = 0
  try {
    const res = await comicApi.scraperMerge({
      comic_id: target.id,
      objs: queue.value.map(item => ({ name: item.scraper_name, url: item.url })),
    })
    mergeTaskId.value = res.data?.task_id ?? 0
    clearTimeout(mergeFallback)
    mergeFallback = setTimeout(() => {
      if (!mergeTaskId.value)
        return
      mergeTaskId.value = 0
      mergeProgress.value = 0
      ElMessage.warning('刮削任务长时间未响应，请到任务中心查看')
      void loadTargets()
    }, 2 * 60 * 1000)
    ElNotification({
      title: '刮削任务已提交',
      message: `${comicDisplayName(target)}：正在抓取详情并合并来源`,
      type: 'success',
      duration: 6000,
    })
  }
  catch {
    ElMessage.error('刮削任务提交失败')
  }
  finally {
    mergeSubmitting.value = false
  }
}

async function onScrapDone(msg: any) {
  if (!mergeTaskId.value)
    return
  const taskId = Number(msg?.data?.task_id)
  if (taskId && taskId !== mergeTaskId.value)
    return
  clearTimeout(mergeFallback)
  mergeTaskId.value = 0
  mergeProgress.value = 0
  queue.value = []
  const targetId = selectedTarget.value?.id
  if (msg?.success) {
    ElNotification({
      title: '刮削完成',
      message: msg?.message || comicDisplayName(selectedTarget.value),
      type: 'success',
      duration: 8000,
    })
  }
  else {
    ElNotification({
      title: '刮削失败',
      message: msg?.message || '请查看任务中心日志',
      type: 'error',
      duration: 8000,
    })
  }
  await loadTargets()
  if (selectedTarget.value) {
    try {
      const res = await comicApi.get(selectedTarget.value.id)
      if (res.data)
        selectedTarget.value = res.data
    }
    catch {}
  }
  if (msg?.success && targetId)
    emit('scraped', targetId)
}

async function importAll() {
  if (importingAll.value || loadAllPending.value)
    return

  const roots = await getComicLibraryRoots()
  hasLibraryConfigured.value = roots.length > 0
  if (!roots.length) {
    try {
      await ElMessageBox.confirm(
        '尚未配置漫画库路径，请先在系统设置中添加 manga_library 路径。',
        '提示',
        { confirmButtonText: '前往设置', cancelButtonText: '取消', type: 'info' },
      )
      visible.value = false
      router.push('/policy')
    }
    catch {}
    return
  }

  try {
    await ElMessageBox.confirm(
      `将扫描以下根目录中的漫画文件（ZIP / CBZ / PDF）并导入：${roots.join('、')}。可能需要较长时间。`,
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
    loadFallback = setTimeout(() => {
      loadAllPending.value = false
      void loadTargets()
    }, 10 * 60 * 1000)
    ElNotification({
      title: '导入任务已开始',
      message: `共发现 ${res.data?.total ?? 0} 个漫画文件，完成后列表会自动刷新。`,
      type: 'success',
      duration: 8000,
      onClick: () => {
        visible.value = false
        router.push('/task')
      },
    })
  }
  catch {
    ElMessage.error('导入失败，请稍后重试')
  }
  finally {
    importingAll.value = false
  }
}

function onLoadDone(msg: any) {
  loadAllPending.value = false
  clearTimeout(loadFallback)
  ElNotification({
    title: msg?.success ? '漫画库导入完成' : '漫画库导入失败',
    message: comicScanMessage(msg?.message),
    type: msg?.success ? 'success' : 'error',
    duration: 8000,
  })
  void loadTargets()
}

onMounted(async () => {
  // 先订阅事件，避免初次自动搜索的结果通知被漏掉
  offSearch = onEvent('comic:search', (msg: any) => {
    void fetchResults(msg.rid)
    if (msg?.data?.name)
      finishSource(msg.data.name)
  })
  offScraping = onEvent('comic:scraping', (msg: any) => {
    const taskId = Number(msg?.data?.task_id)
    if (!mergeTaskId.value || (taskId && taskId !== mergeTaskId.value))
      return
    const total = Number(msg?.data?.total) || 0
    const done = Number(msg?.data?.proccess) || 0
    if (total > 0)
      mergeProgress.value = Math.min(100, Math.round(done / total * 100))
  })
  offScrap = onEvent('comic:scrap', (msg: any) => void onScrapDone(msg))
  offLoad = onEvent('comic:load', (msg: any) => onLoadDone(msg))

  const roots = await getComicLibraryRoots()
  hasLibraryConfigured.value = roots.length > 0
  await loadTargets()

  // 从漫画详情打开时，直接定位目标漫画并搜索
  if (props.comicId) {
    try {
      const res = await comicApi.get(props.comicId)
      if (res.data && res.data.id) {
        selectedTarget.value = res.data
        search.keyword = comicSearchKeyword(res.data)
        search.page = 1
        await doSearch()
      }
    }
    catch {}
  }
})

onBeforeUnmount(() => {
  clearTimeout(searchFallback)
  clearInterval(searchPoll)
  clearTimeout(loadFallback)
  clearTimeout(mergeFallback)
  offSearch?.()
  offScrap?.()
  offScraping?.()
  offLoad?.()
})
</script>

<template>
  <el-dialog
    v-model="visible"
    width="min(1360px, 96vw)"
    top="4vh"
    :fullscreen="isMobile"
    :close-on-click-modal="false"
    class="comic-scrape-dialog"
  >
    <template #header>
      <div class="flex items-center gap-2.5">
        <div class="comic-gradient h-9 w-9 flex items-center justify-center rounded-xl text-text shadow-lg shadow-primary/20">
          <el-icon :size="18">
            <MagicStick />
          </el-icon>
        </div>
        <div>
          <h2 class="text-base text-main font-bold leading-tight">
            漫画刮削
          </h2>
          <p class="text-[11px] text-muted">
            选择漫画 → 搜索来源 → 合并刮削（点击结果卡片可打开来源页核对）
          </p>
        </div>
      </div>
    </template>

    <div class="flex flex-col gap-3 md:h-[74vh] md:min-h-0 md:flex-row md:gap-0 md:overflow-hidden">
      <!-- 左：漫画列表 -->
      <aside class="w-full flex flex-col border border-base rounded-xl bg-card md:w-64 md:border-0 md:border-r md:rounded-none">
        <div class="border-b border-base px-3 py-2.5">
          <div class="flex items-center justify-between gap-2">
            <h2 class="flex items-center gap-1.5 text-sm text-main font-semibold">
              <el-icon class="text-primary" :size="15">
                <DataAnalysis />
              </el-icon>
              待刮削漫画
            </h2>
            <span class="rounded-full bg-input px-2 py-0.5 text-[10px] text-muted font-medium">
              {{ targetsTotal }}
            </span>
          </div>
          <el-input
            v-model="targetsKeyword"
            class="mt-2"
            size="small"
            clearable
            placeholder="筛选标题，回车搜索"
            :prefix-icon="Search"
            @keyup.enter="loadTargets"
            @clear="loadTargets"
          />
          <div class="mt-2 flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              <span class="text-[11px] text-muted">仅未刮削</span>
              <el-switch v-model="onlyUnscraped" size="small" @change="loadTargets" />
            </div>
            <div class="flex items-center gap-1">
              <el-button size="small" :icon="Upload" :loading="importingAll || loadAllPending" @click="importAll">
                {{ loadAllPending ? '导入中…' : '导入漫画库' }}
              </el-button>
              <el-button size="small" :icon="Refresh" circle :loading="targetsLoading" @click="loadTargets" />
            </div>
          </div>
        </div>

        <div class="max-h-56 flex-1 overflow-y-auto md:max-h-none">
          <button
            v-for="comic in targets"
            :key="comic.id"
            type="button"
            class="w-full flex items-center gap-2.5 border-b border-base px-3 py-2.5 text-left transition hover:bg-primary/5"
            :class="selectedTarget?.id === comic.id ? 'bg-primary/8' : ''"
            @click="selectTarget(comic)"
          >
            <span class="h-14 w-10 shrink-0 overflow-hidden border border-base rounded-lg bg-input">
              <el-image v-if="comic.cover" :src="comicCoverUrl(comic.id)" fit="cover" lazy class="h-full w-full">
                <template #error>
                  <span class="h-full w-full flex items-center justify-center text-faint">
                    <el-icon :size="16">
                      <DataAnalysis />
                    </el-icon>
                  </span>
                </template>
              </el-image>
              <span v-else class="h-full w-full flex items-center justify-center text-faint">
                <el-icon :size="16">
                  <DataAnalysis />
                </el-icon>
              </span>
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-xs text-main font-medium" :title="comicDisplayName(comic)">
                {{ comicDisplayName(comic) }}
              </span>
              <span class="mt-0.5 block truncate text-[10px] text-muted">
                {{ comic.page_count }} 页 · {{ formatFileSize(comic.size) || comic.format?.toUpperCase() }}
              </span>
              <span v-if="selectedTarget?.id === comic.id" class="mt-1 inline-flex items-center gap-1 text-[10px] text-primary font-medium">
                <el-icon :size="11">
                  <Check />
                </el-icon>
                已选择
              </span>
            </span>
          </button>

          <div v-if="!targetsLoading && !targets.length" class="px-4 py-10 text-center text-xs text-muted">
            <el-icon :size="28" class="mb-2 opacity-40">
              <DataAnalysis />
            </el-icon>
            <p>{{ onlyUnscraped ? '没有未刮削的漫画' : '漫画库为空' }}</p>
            <p v-if="!hasLibraryConfigured" class="mt-1">
              请先在系统设置中配置漫画库路径
            </p>
          </div>
          <div v-else-if="targetsLoading" class="flex items-center justify-center gap-2 py-6 text-xs text-muted">
            <el-icon class="is-loading" :size="14">
              <Refresh />
            </el-icon>
            加载中…
          </div>
        </div>
      </aside>

      <!-- 中：搜索结果 -->
      <section class="min-h-0 min-w-0 flex flex-1 flex-col border border-base rounded-xl bg-page md:border-0 md:rounded-none">
        <div class="border-b border-base bg-card p-3 md:p-4">
          <div class="flex flex-wrap items-center gap-2">
            <el-select v-model="search.name" class="w-28">
              <el-option v-for="s in COMIC_SCRAPERS" :key="s.value" :value="s.value" :label="s.label" />
            </el-select>
            <el-input
              v-model="search.keyword"
              placeholder="输入漫画标题进行搜索…"
              class="min-w-0 flex-1 basis-full sm:basis-auto"
              clearable
              @keyup.enter="doSearch"
            >
              <template #prepend>
                <el-button :icon="Search" @click="doSearch" />
              </template>
            </el-input>
            <el-input-number v-model="search.page" :min="1" class="hidden w-24 sm:flex" controls-position="right" />
            <el-button type="primary" class="w-full sm:w-auto" :loading="searchLoading" @click="doSearch">
              搜索
            </el-button>
          </div>

          <div v-if="resultSources.length" class="mt-3 flex flex-wrap gap-1.5">
            <button
              v-for="source in resultSources"
              :key="source"
              type="button"
              class="rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors"
              :class="activeSource === source
                ? 'bg-primary text-text'
                : 'bg-input text-muted hover:bg-primary/10 hover:text-primary'"
              @click="activeSource = source"
            >
              {{ sourceLabel(source) }}
              <span class="ml-0.5 opacity-75">{{ resultsMap.get(source)?.length ?? 0 }}</span>
            </button>
          </div>

          <el-progress
            v-if="searchLoading"
            :percentage="searchProgress"
            :stroke-width="2"
            :show-text="false"
            class="mt-3"
          />
        </div>

        <div class="min-h-64 flex-1 p-3 md:min-h-0 md:overflow-y-auto md:p-4">
          <div v-if="searchLoading && !totalResults" class="h-full flex items-center justify-center py-16">
            <div class="flex flex-col items-center gap-3 text-muted">
              <el-icon class="is-loading text-primary" :size="36">
                <Refresh />
              </el-icon>
              <p class="text-sm">
                正在从刮削源抓取数据…
              </p>
            </div>
          </div>

          <div v-else-if="!resultSources.length" class="h-full flex flex-col items-center justify-center py-16 text-muted">
            <el-icon :size="44" class="mb-3 opacity-30">
              <Search />
            </el-icon>
            <p class="text-sm">
              {{ selectedTarget ? '搜索并查看来源结果，点击卡片打开来源页，勾选后合并刮削' : '在左侧选择一部漫画开始刮削' }}
            </p>
          </div>

          <div v-else class="grid grid-cols-2 gap-3 lg:grid-cols-5 md:grid-cols-4 sm:grid-cols-3 xl:grid-cols-6 md:gap-4">
            <div
              v-for="item in currentResults"
              :key="item.url"
              class="group relative overflow-hidden rounded-xl bg-card text-left shadow-sm ring-1 ring-transparent transition-all hover:shadow-lg"
              :class="isSelected(item) ? 'ring-2 ring-primary/40' : ''"
            >
              <a
                :href="item.url"
                target="_blank"
                rel="noopener noreferrer"
                class="block"
                :title="`打开来源页面：${item.name}`"
              >
                <span class="relative block aspect-[3/4] w-full bg-input">
                  <img
                    v-if="item.cover"
                    :src="imageUrl(item.cover)"
                    :alt="item.name"
                    loading="lazy"
                    class="h-full w-full object-cover"
                  >
                  <span v-else class="h-full w-full flex items-center justify-center text-xs text-muted">
                    No Cover
                  </span>
                  <span class="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all group-hover:bg-black/25 group-hover:opacity-100">
                    <span class="flex items-center gap-1 rounded-full bg-black/65 px-2 py-1 text-[10px] text-white font-medium">
                      <el-icon :size="12">
                        <Link />
                      </el-icon>
                      查看来源
                    </span>
                  </span>
                </span>
                <span class="block p-2">
                  <span class="block truncate text-[11px] text-main font-medium" :title="item.name">{{ item.name }}</span>
                  <span class="mt-0.5 block truncate text-[10px] text-muted">{{ item.scraper_name || activeSource }}</span>
                </span>
              </a>
              <button
                type="button"
                class="absolute left-1.5 top-1.5 z-10 flex items-center gap-0.5 border border-white/20 rounded-md px-1.5 py-0.5 text-[10px] font-semibold shadow transition"
                :class="isSelected(item)
                  ? 'bg-primary text-text'
                  : 'bg-black/60 text-white hover:bg-primary hover:text-text'"
                :aria-label="isSelected(item) ? '移出刮削队列' : '加入刮削队列'"
                @click.stop="toggleSelect(item)"
              >
                <el-icon v-if="isSelected(item)" :size="11">
                  <Check />
                </el-icon>
                {{ isSelected(item) ? `已选 #${queueIndex(item) + 1}` : '选择' }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- 右：刮削队列 -->
      <aside class="w-full flex flex-col border border-base rounded-xl bg-card md:w-72 md:border-0 md:border-l md:rounded-none">
        <div class="border-b border-base px-3 py-2.5">
          <h2 class="flex items-center gap-1.5 text-sm text-main font-semibold">
            <el-icon class="text-primary" :size="15">
              <MagicStick />
            </el-icon>
            待刮削
            <span class="rounded-full bg-input px-2 py-0.5 text-[10px] text-muted font-medium">
              {{ queue.length }}
            </span>
          </h2>
          <p class="mt-1 text-[10px] text-muted">
            多选时第一个来源作为合并基准
          </p>
        </div>

        <div class="border-b border-base p-3">
          <div v-if="selectedTarget" class="flex items-center gap-2.5">
            <span class="h-14 w-10 shrink-0 overflow-hidden border border-base rounded-lg bg-input">
              <el-image v-if="selectedTarget.cover" :src="comicCoverUrl(selectedTarget.id)" fit="cover" class="h-full w-full" />
              <span v-else class="h-full w-full flex items-center justify-center text-faint">
                <el-icon :size="16">
                  <DataAnalysis />
                </el-icon>
              </span>
            </span>
            <div class="min-w-0">
              <p class="truncate text-xs text-main font-semibold" :title="comicDisplayName(selectedTarget)">
                {{ comicDisplayName(selectedTarget) }}
              </p>
              <p class="mt-0.5 truncate text-[10px] text-muted" :title="selectedTarget.file_name">
                {{ fileNameOf(selectedTarget.file_name) }}
              </p>
              <p class="text-[10px] text-muted">
                {{ selectedTarget.page_count }} 页
              </p>
            </div>
          </div>
          <p v-else class="py-2 text-center text-[11px] text-muted">
            尚未选择目标漫画
          </p>
        </div>

        <div class="max-h-56 min-h-32 flex-1 overflow-y-auto p-3 md:max-h-none">
          <div v-if="!queue.length" class="py-6 text-center text-[11px] text-muted">
            点击搜索结果左上角“选择”<br>添加到刮削队列
          </div>
          <div v-else class="space-y-2">
            <div
              v-for="item in queue"
              :key="item.url"
              class="flex items-center gap-2 border border-base rounded-lg p-1.5"
            >
              <span class="w-5 shrink-0 text-center text-[10px] text-muted font-mono">{{ queueIndex(item) + 1 }}</span>
              <a
                :href="item.url"
                target="_blank"
                rel="noopener noreferrer"
                class="min-w-0 flex flex-1 items-center gap-2 hover:text-primary"
                :title="`打开来源页面：${item.name}`"
              >
                <img v-if="item.cover" :src="imageUrl(item.cover)" :alt="item.name" class="h-11 w-8 shrink-0 rounded bg-input object-cover">
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-[11px] text-main font-medium" :title="item.name">{{ item.name }}</span>
                  <span class="block truncate text-[10px] text-muted">
                    {{ item.scraper_name || activeSource }}
                    <span v-if="queueIndex(item) === 0" class="ml-1 rounded bg-primary/10 px-1 text-primary">基准</span>
                  </span>
                </span>
                <el-icon :size="12" class="shrink-0 text-muted">
                  <Link />
                </el-icon>
              </a>
              <button
                type="button"
                class="h-7 w-7 flex shrink-0 items-center justify-center rounded text-muted transition hover:bg-input hover:text-error"
                aria-label="移出队列"
                @click="toggleSelect(item)"
              >
                <el-icon :size="13">
                  <Delete />
                </el-icon>
              </button>
            </div>
          </div>
        </div>

        <div class="border-t border-base p-3">
          <div v-if="mergeTaskId" class="mb-2">
            <el-progress :percentage="mergeProgress" :stroke-width="4" />
          </div>
          <el-button
            type="primary"
            class="w-full"
            :loading="mergeSubmitting || !!mergeTaskId"
            :disabled="!selectedTarget || !queue.length"
            @click="submitMerge"
          >
            {{ mergeTaskId ? '刮削中…' : '开始刮削' }}
          </el-button>
          <div class="mt-2 flex justify-center">
            <el-button link size="small" :disabled="!queue.length" @click="queue = []">
              清空队列
            </el-button>
          </div>
        </div>
      </aside>
    </div>
  </el-dialog>
</template>

<style scoped>
.comic-gradient {
  background-image: linear-gradient(135deg, rgba(var(--c-primary), 1), rgba(var(--c-primary-hover), 1));
}
</style>
