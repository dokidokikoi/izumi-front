<script setup lang="ts">
import type { Brand, Category, Game, GameListReq, Series, Tag } from '~/types'
import { RefreshLeft, Search, Sort, Upload } from '@element-plus/icons-vue'
import { useDebounceFn } from '@vueuse/core'
import { ElMessage } from 'element-plus'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { brandApi, categoryApi, gameApi, seriesApi, tagApi } from '~/apis/game'
import { useGameStore } from '~/stores/gameStore'

const router = useRouter()
const route = useRoute()
const gameStore = useGameStore()

// --- 1. 核心状态 ---
const loadMoreTrigger = ref<HTMLElement | null>(null)
const games = ref<Game[]>([])
const loading = ref(false)
const hasMore = ref(true)
const isInitialLoad = ref(true)

// 字典数据
const dicts = reactive({
  categories: [] as Category[],
  series: [] as Series[],
  tags: [] as Tag[],
  brands: [] as Brand[],
})

// 筛选条件 (与 URL 参数保持一致)
const filters = reactive<Partial<GameListReq>>({
  page: 1,
  page_size: 24,
  order_by: 'id desc',
  keyword: '',
  tags: [],
  category: undefined,
  series: undefined,
  brand: undefined,
})

const orderOptions = [
  { label: '最新导入', value: 'id desc' },
  { label: '最早导入', value: 'id asc' },
  { label: '名称 A-Z', value: 'name asc' },
  { label: '名称 Z-A', value: 'name desc' },
  { label: '发售时间新到旧', value: 'issue_date desc' },
  { label: '发售时间旧到新', value: 'issue_date asc' },
  { label: '随机排序', value: 'random' },
] as const

// --- 2. 初始化与数据同步 ---

// 初始化：获取字典 + 从 URL 恢复状态
onMounted(async () => {
  // 并行请求字典，不阻塞主列表加载
  Promise.all([
    categoryApi.list().then(res => dicts.categories = res.data),
    seriesApi.list().then(res => dicts.series = res.data.list),
    tagApi.listByMedia('game').then(res => dicts.tags = res.data.list),
    brandApi.list().then(res => dicts.brands = res.data.list),
  ])

  restoreFiltersFromUrl()
  // 立即触发第一次搜索
  await doSearch({ reset: true })

  // 启动无限滚动监听
  setupIntersectionObserver()
})

function restoreFiltersFromUrl() {
  const q = route.query
  if (q.tags)
    filters.tags = Array.isArray(q.tags) ? q.tags.map(Number) : [Number(q.tags)]
  if (q.category)
    filters.category = Number(q.category)
  if (q.series)
    filters.series = Number(q.series)
  if (q.brand)
    filters.brand = Number(q.brand)
  if (q.keyword) {
    filters.keyword = q.keyword as string
    gameStore.searchQuery = q.keyword as string // 同步到 Store
  }
  if (q.order_by) {
    filters.order_by = q.order_by as string
    gameStore.sortBy = q.order_by as string
  }
}

// --- 3. 搜索核心逻辑 (优化版) ---

// 执行搜索;opt.reset 为 true 时重置列表(筛选条件变化),否则为追加模式
async function doSearch(opt: { reset: boolean } = { reset: false }) {
  if (loading.value)
    return
  loading.value = true

  try {
    if (opt.reset) {
      filters.page = 1
      hasMore.value = true
      // 如果不是初始化，平滑滚动到顶部
      if (!isInitialLoad.value)
        window.scrollTo({ top: 0, behavior: 'smooth' })
    }

    // 确保 Store 的关键词同步
    filters.keyword = gameStore.searchQuery

    // 发起请求
    const res = await gameApi.search(filters)
    const list = res.data.list || []

    let fresh = list
    if (opt.reset) {
      games.value = list
    }
    else {
      const existing = new Set(games.value.map(game => game.id))
      fresh = list.filter(game => !existing.has(game.id))
      games.value.push(...fresh)
    }

    // 计算是否有更多数据；随机排序时整页重复则停止加载
    hasMore.value = list.length >= (filters.page_size || 24) && fresh.length > 0

    // 页码递增准备下一次
    if (hasMore.value)
      filters.page!++

    // 搜索成功后，静默更新 URL (不刷新页面)
    syncUrl()
  }
  catch (error) {
    console.error('Search failed:', error)
  }
  finally {
    loading.value = false
    isInitialLoad.value = false
    gameStore.searchTrigger = false
  }
}

// 防抖搜索：用于 keyword 输入或筛选变化
// 500ms 内多次变化只会触发一次
const debouncedSearch = useDebounceFn(() => {
  doSearch({ reset: true })
}, 500)

// 更新 URL Query 参数，方便分享
function syncUrl() {
  const query: any = { ...filters }
  // 移除空值和无关字段，保持 URL 干净
  delete query.page
  delete query.page_size
  if (!query.keyword)
    delete query.keyword
  if (!query.category)
    delete query.category
  if (!query.series)
    delete query.series
  if (!query.brand)
    delete query.brand
  if (Array.isArray(query.tags) && query.tags.length === 0)
    delete query.tags

  router.replace({ query })
}

// --- 4. 监听器 ---

// 监听 filters 变化自动搜索
// 注意：排除 page 的变化，因为 page 变化是由 loadMore 触发的，不需要防抖重置
watch(
  () => [filters.category, filters.series, filters.brand, filters.tags, filters.order_by],
  () => {
    debouncedSearch()
  },
)

// 监听全局搜索词 (Store)
watch(() => gameStore.searchTrigger, (val) => {
  if (!val)
    return
  if (gameStore.sortBy)
    filters.order_by = gameStore.sortBy
  debouncedSearch()
})

function onOrderChange(value: string) {
  gameStore.sortBy = value
}

// 监听重置
function resetFilters() {
  filters.tags = []
  filters.category = undefined
  filters.series = undefined
  filters.brand = undefined
  filters.order_by = 'id desc'
  gameStore.sortBy = 'id desc'
  gameStore.searchQuery = ''
  debouncedSearch()
}

// --- 5. 无限滚动 ---
function setupIntersectionObserver() {
  const observer = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting && hasMore.value && !loading.value) {
      // 节流加载更多，防止瞬间多次触发
      doSearch({ reset: false })
    }
  }, { rootMargin: '400px' }) // 提前 400px 预加载，体验更顺滑

  if (loadMoreTrigger.value)
    observer.observe(loadMoreTrigger.value)
}

// 辅助：判断是否有筛选条件处于激活状态
const hasActiveFilters = computed(() => {
  return !!(filters.category || filters.series || filters.brand || filters.tags?.length
    || (filters.order_by && filters.order_by !== 'id desc'))
})

// --- 6. 从本地游戏库导入游戏信息 ---
const importing = ref(false)

function importAllGames() {
  if (importing.value)
    return
  importing.value = true
  gameApi.loadAll()
    .then(() => {
      ElMessage.success('导入任务已提交，完成后可在任务中心查看进度')
    })
    .catch((err) => {
      if (err?.isAxiosError)
        ElMessage.error('导入失败，请稍后重试')
    })
    .finally(() => {
      importing.value = false
    })
}

function go(id: number) {
  const { href } = router.resolve(`/games/${id}`)
  window.open(href, '_blank')
}
</script>

<template>
  <div class="min-h-screen bg-page pb-16">
    <!-- 1. 顶部筛选控制栏 (吸顶) -->
    <div
      class="sticky top-0 z-30 border-b transition-all"
      :class="gameStore.showAdvanced ? 'bg-card/95 shadow-lg border-base/80 backdrop-blur-2xl' : 'bg-transparent border-transparent'"
    >
      <div v-show="gameStore.showAdvanced" class="mx-auto max-h-[70vh] max-w-[1600px] overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
        <!-- 筛选器网格 -->
        <div class="grid grid-cols-1 mb-5 gap-4 lg:grid-cols-4 sm:grid-cols-2 xl:grid-cols-5 sm:gap-5">
          <!-- 标签 (多选) - 占据更大空间 -->
          <div class="col-span-1 lg:col-span-2 sm:col-span-2 xl:col-span-2">
            <label class="mb-1.5 block text-[10px] text-main font-semibold tracking-widest uppercase">
              Tags
            </label>
            <el-select
              v-model="filters.tags"
              filterable collapse-tags collapse-tags-tooltip multiple
              placeholder="选择标签筛选..."
              class="w-full"
              size="large"
            >
              <el-option v-for="tag in dicts.tags" :key="tag.id" :value="tag.id" :label="tag.name" />
            </el-select>
          </div>

          <!-- 分类 -->
          <div>
            <label class="mb-1.5 block text-[10px] text-main font-semibold tracking-widest uppercase">
              Category
            </label>
            <el-select v-model="filters.category" clearable placeholder="全部分类" class="w-full" size="large">
              <el-option v-for="c in dicts.categories" :key="c.id" :value="c.id" :label="c.name" />
            </el-select>
          </div>

          <!-- 系列 -->
          <div>
            <label class="mb-1.5 block text-[10px] text-main font-semibold tracking-widest uppercase">
              Series
            </label>
            <el-select v-model="filters.series" clearable filterable placeholder="全部系列" class="w-full" size="large">
              <el-option v-for="s in dicts.series" :key="s.id" :value="s.id" :label="s.name" />
            </el-select>
          </div>

          <!-- 开发商 -->
          <div>
            <label class="mb-1.5 block text-[10px] text-main font-semibold tracking-widest uppercase">
              Brand
            </label>
            <el-select v-model="filters.brand" clearable filterable placeholder="全部厂商" class="w-full" size="large">
              <el-option v-for="d in dicts.brands" :key="d.id" :value="d.id" :label="d.name" />
            </el-select>
          </div>
        </div>

        <!-- 底部状态行 -->
        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-base/50 pt-4">
          <div class="flex flex-wrap items-center gap-2 sm:gap-4">
            <!-- 加载状态 -->
            <transition name="fade">
              <span v-if="loading" class="flex items-center gap-2 text-sm text-primary font-medium">
                <div class="relative h-3 w-3">
                  <div class="absolute inset-0 animate-ping rounded-full bg-primary opacity-75" />
                  <div class="absolute inset-0 rounded-full bg-primary" />
                </div>
                正在搜索...
              </span>
            </transition>

            <!-- 结果计数 -->
            <transition name="fade">
              <span v-if="!loading" class="text-sm text-muted">
                <span class="text-main font-semibold">{{ games.length }}</span>
                <span class="mx-1 text-muted">/</span>
                个结果
              </span>
            </transition>

            <!-- 排序 -->
            <div class="flex items-center gap-2">
              <span class="flex items-center gap-1 text-xs text-muted">
                <el-icon :size="12"><Sort /></el-icon>
                排序
              </span>
              <el-select v-model="filters.order_by" class="w-40" size="small" @change="onOrderChange">
                <el-option v-for="option in orderOptions" :key="option.value" :label="option.label" :value="option.value" />
              </el-select>
            </div>

            <!-- 已选条件徽章 -->
            <transition name="scale-in">
              <span v-if="hasActiveFilters" class="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[11px] text-primary font-medium ring-1 ring-primary/20">
                <svg class="h-3 w-3" fill="currentColor" viewBox="0 0 20 20">
                  <path fill-rule="evenodd" d="M3 3a1 1 0 011-1h12a1 1 0 011 1v3a1 1 0 01-.293.707L12 11.414V15a1 1 0 01-.293.707l-2 2A1 1 0 018 17v-5.586L3.293 6.707A1 1 0 013 6V3z" clip-rule="evenodd" />
                </svg>
                已启用筛选
              </span>
            </transition>
          </div>

          <!-- 清除按钮 -->
          <transition name="slide-up">
            <button
              v-if="hasActiveFilters"
              class="group flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-main font-medium transition-all hover:bg-error/10 hover:text-error"
              @click="resetFilters"
            >
              <el-icon class="transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-180">
                <RefreshLeft />
              </el-icon>
              清除筛选
            </button>
          </transition>
        </div>
      </div>
    </div>

    <!-- 2. 列表主体 -->
    <div class="mx-auto max-w-[1920px] px-4 py-8 lg:px-8 lg:py-10 sm:px-6 sm:py-6">
      <!-- 操作栏 -->
      <div class="mb-5 flex justify-end">
        <el-button
          type="primary"
          :icon="Upload"
          :loading="importing"
          @click="importAllGames"
        >
          导入游戏信息
        </el-button>
      </div>

      <!-- 骨架屏 (Loading Skeleton) -->
      <transition name="fade" mode="out-in">
        <div v-if="isInitialLoad" key="skeleton" class="grid grid-cols-2 gap-4 2xl:grid-cols-6 lg:grid-cols-4 md:grid-cols-3 xl:grid-cols-5 2xl:gap-5 sm:gap-5">
          <div v-for="i in 18" :key="i" class="flex flex-col gap-3">
            <div class="aspect-[9/12] w-full animate-pulse rounded-2xl from-input to-card bg-gradient-to-br" />
            <div class="space-y-2">
              <div class="h-4 w-full animate-pulse rounded bg-input" />
              <div class="h-3 w-1/2 animate-pulse rounded bg-input" />
            </div>
          </div>
        </div>

        <!-- 真实列表 -->
        <div v-else key="list" class="grid grid-cols-2 gap-4 2xl:grid-cols-6 lg:grid-cols-4 md:grid-cols-3 xl:grid-cols-5 2xl:gap-5 sm:gap-5">
          <GameCard
            v-for="game in games"
            :key="game.id"
            :game="game"
            class="group/card"
            @click="go(game.id)"
          />
        </div>
      </transition>

      <!-- 3. 底部状态与触发器 -->
      <div ref="loadMoreTrigger" class="mt-16 flex flex-col items-center justify-center gap-6 py-10">
        <!-- 加载中动画 -->
        <div v-if="loading && !isInitialLoad" class="flex items-center gap-3 border border-base rounded-full bg-card px-6 py-3 shadow-sm">
          <div class="relative h-5 w-5">
            <div class="absolute inset-0 animate-spin border-2 border-primary/30 rounded-full" />
            <div class="absolute inset-0 animate-spin border-2 border-transparent border-t-primary rounded-full" />
          </div>
          <span class="text-sm text-muted font-medium">加载更多游戏...</span>
        </div>

        <!-- 到底了 -->
        <div v-else-if="!hasMore && games.length > 0" class="flex items-center gap-5 text-xs text-muted tracking-[0.2em] uppercase">
          <span class="h-px w-16 from-transparent to-input bg-gradient-to-r" />
          <span class="font-medium">已到底部</span>
          <span class="h-px w-16 from-transparent to-input bg-gradient-to-l" />
        </div>

        <!-- 空状态 -->
        <div v-else-if="!loading && games.length === 0" class="flex flex-col items-center py-16">
          <div class="relative mb-6">
            <div class="absolute inset-0 animate-pulse rounded-full bg-primary/10 blur-2xl" />
            <div class="relative h-24 w-24 flex items-center justify-center rounded-full from-input to-card bg-gradient-to-br shadow-xl">
              <el-icon :size="40" class="text-faint">
                <Search />
              </el-icon>
            </div>
          </div>
          <h3 class="mb-2 text-xl text-main font-bold">
            没有找到相关游戏
          </h3>
          <p class="mb-6 text-sm text-muted">
            尝试切换筛选条件或更换搜索关键词
          </p>
          <button
            class="group inline-flex items-center gap-2 rounded-xl from-primary to-hover bg-gradient-to-r px-6 py-2.5 text-sm text-text font-semibold shadow-lg shadow-primary/20 transition-all hover:scale-105 hover:shadow-primary/20 hover:shadow-xl"
            @click="resetFilters"
          >
            <el-icon class="transition-transform group-hover:-rotate-180">
              <RefreshLeft />
            </el-icon>
            清空所有筛选
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Element UI 覆盖样式：让 Select 看起来更干净 */
:deep(.el-input__wrapper) {
  box-shadow: none !important;
  background-color: rgba(var(--c-bg-input), 1) !important;
  border: 1px solid rgba(var(--c-border), 1) !important;
  border-radius: 0.75rem !important;
  transition: all 0.2s ease;
  padding: 0.5rem 0.75rem !important;
}

:deep(.el-select:hover .el-input__wrapper) {
  border-color: rgba(var(--c-primary), 0.8) !important;
  background-color: rgba(var(--c-bg-input), 1) !important;
}

:deep(.el-select .el-input.is-focus .el-input__wrapper) {
  box-shadow: 0 0 0 3px rgba(var(--c-primary), 0.1) !important;
  border-color: rgba(var(--c-primary), 1) !important;
  background-color: rgba(var(--c-bg-card), 1) !important;
}

:deep(.el-input__inner) {
  font-size: 0.875rem;
  font-weight: 500;
  color: rgba(var(--c-text-muted), 1);
}

:deep(.el-select__placeholder) {
  color: rgba(var(--c-text-faint), 1);
  font-weight: 400;
}

/* 暗黑模式适配 */

/* 下拉菜单样式 */
:deep(.el-select-dropdown__item) {
  border-radius: 0.5rem;
  margin: 0.125rem 0.5rem;
  transition: all 0.15s ease;
}

:deep(.el-select-dropdown__item:hover) {
  background-color: rgba(var(--c-primary), 0.08);
}

:deep(.el-select-dropdown__item.is-selected) {
  background-color: rgba(var(--c-primary), 1);
  color: rgb(var(--c-text-on-primary));
  font-weight: 500;
}

/* 过渡动画 */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.25s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.scale-in-enter-active {
  transition: all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.scale-in-leave-active {
  transition: all 0.2s ease-in;
}

.scale-in-enter-from {
  opacity: 0;
  transform: scale(0.9);
}

.scale-in-leave-to {
  opacity: 0;
  transform: scale(0.95);
}

.slide-up-enter-active,
.slide-up-leave-active {
  transition: all 0.25s ease;
}

.slide-up-enter-from,
.slide-up-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
</style>
