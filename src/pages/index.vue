<script setup lang="ts">
import type { PanelStats, Series } from '~/types'
import { gameApi, seriesApi } from '~/apis/game'

defineOptions({
  name: 'IndexPage',
})

const router = useRouter()
const { t } = useI18n()

useHead({
  title: () => t('button.home'),
})

const emptyPanel: PanelStats = {
  games: 0,
  local_games: 0,
  tags: 0,
  used_tags: 0,
  comics: 0,
  scraped_comics: 0,
  comic_libraries: 0,
  comic_tags: 0,
  asmr: 0,
  asmr_works: 0,
  asmr_local_works: 0,
  asmr_tags: 0,
  books: 0,
  book_queues: 0,
  book_reading: 0,
  book_finished: 0,
}

const panel = reactive<PanelStats>({ ...emptyPanel })
const loading = ref(true)

function loadPanel() {
  loading.value = true
  return gameApi.panel()
    .then((res) => {
      Object.assign(panel, emptyPanel, res.data ?? {})
    })
    .catch(() => {})
    .finally(() => {
      loading.value = false
    })
}

const mediaSections = computed(() => [
  {
    key: 'games',
    title: '游戏',
    subtitle: '游戏库、本地文件与标签统计',
    icon: 'i-carbon-game-console',
    color: 'text-primary',
    iconBg: 'bg-primary/10',
    link: '/games',
    stats: [
      { label: '游戏总数', value: panel.games, sub: '已入库游戏信息', icon: 'i-carbon-game-console', color: 'text-primary', iconBg: 'bg-primary/10' },
      { label: '本地游戏', value: panel.local_games, sub: '已下载 / 保存', icon: 'i-carbon-vmdk-disk', color: 'text-success', iconBg: 'bg-success/10' },
      { label: '标签总数', value: panel.tags, sub: '全部分类标签', icon: 'i-carbon-tag', color: 'text-warning', iconBg: 'bg-warning/10' },
      { label: '活跃标签', value: panel.used_tags, sub: '已关联游戏', icon: 'i-carbon-bookmark-filled', color: 'text-error', iconBg: 'bg-error/10' },
    ],
  },
  {
    key: 'comics',
    title: '漫画',
    subtitle: '漫画库、刮削进度与标签统计',
    icon: 'i-carbon-book',
    color: 'text-primary',
    iconBg: 'bg-primary/10',
    link: '/comics',
    stats: [
      { label: '漫画总数', value: panel.comics, sub: `${panel.comic_libraries} 个漫画分类`, icon: 'i-carbon-book', color: 'text-primary', iconBg: 'bg-primary/10' },
      { label: '已刮削', value: panel.scraped_comics, sub: '已完成元数据刮削', icon: 'i-carbon-checkmark-filled', color: 'text-success', iconBg: 'bg-success/10' },
      { label: '未刮削', value: Math.max(0, panel.comics - panel.scraped_comics), sub: '等待刮削', icon: 'i-carbon-warning-alt', color: 'text-warning', iconBg: 'bg-warning/10' },
      { label: '漫画标签', value: panel.comic_tags, sub: '已关联漫画', icon: 'i-carbon-tag', color: 'text-error', iconBg: 'bg-error/10' },
    ],
  },
  {
    key: 'books',
    title: '书籍',
    subtitle: '书库、阅读队列与阅读进度',
    icon: 'i-carbon-catalog',
    color: 'text-primary',
    iconBg: 'bg-primary/10',
    link: '/books',
    stats: [
      { label: '书籍总数', value: panel.books ?? 0, sub: '已入库书籍', icon: 'i-carbon-catalog', color: 'text-primary', iconBg: 'bg-primary/10' },
      { label: '阅读队列', value: panel.book_queues ?? 0, sub: '含默认待阅读队列', icon: 'i-carbon-list-boxes', color: 'text-success', iconBg: 'bg-success/10' },
      { label: '阅读中', value: panel.book_reading ?? 0, sub: '已开始阅读', icon: 'i-carbon-book', color: 'text-warning', iconBg: 'bg-warning/10' },
      { label: '已读完', value: panel.book_finished ?? 0, sub: '完成阅读', icon: 'i-carbon-checkmark-filled', color: 'text-error', iconBg: 'bg-error/10' },
    ],
  },
  {
    key: 'asmr',
    title: 'ASMR',
    subtitle: '音声作品、本地版本与标签统计',
    icon: 'i-carbon-headphones',
    color: 'text-primary',
    iconBg: 'bg-primary/10',
    link: '/asmr',
    stats: [
      { label: 'ASMR 总数', value: panel.asmr, sub: '已入库音声作品', icon: 'i-carbon-headphones', color: 'text-primary', iconBg: 'bg-primary/10' },
      { label: '作品版本', value: panel.asmr_works, sub: '含多语言 / 多版本', icon: 'i-carbon-music', color: 'text-success', iconBg: 'bg-success/10' },
      { label: '本地作品', value: panel.asmr_local_works, sub: '已保存本地文件', icon: 'i-carbon-cloud-download', color: 'text-warning', iconBg: 'bg-warning/10' },
      { label: 'ASMR 标签', value: panel.asmr_tags, sub: '已关联 ASMR', icon: 'i-carbon-tag', color: 'text-error', iconBg: 'bg-error/10' },
    ],
  },
])

const seriesList = ref<Series[]>([])
const pageSize = ref(10)
function getSeries() {
  seriesApi.list(1, pageSize.value).then((res) => {
    // 后端在无数据时可能返回 list: null，这里兜底为空数组
    seriesList.value = res.data?.list ?? []
  }).catch(() => {})
}
function toggleSeries() {
  pageSize.value = pageSize.value === 0 ? 10 : 0
  getSeries()
}

onMounted(() => {
  loadPanel()
  getSeries()
})

function go(seriesId: number) {
  const { href } = router.resolve(`/games?series=${seriesId}`)
  window.open(href, '_blank')
}
</script>

<template>
  <!-- 外层容器：限制最大宽度，居中，使用主题背景色 -->
  <div class="min-h-full w-full p-4 text-main lg:p-10 sm:p-6">
    <!-- 1. 头部区域 (Hero Section) -->
    <div class="mb-10 flex flex-col items-center gap-4 md:flex-row md:items-start">
      <img src="/pwa-512x512.png" alt="Logo" class="h-20 w-20 rounded-xl shadow-sm transition hover:scale-105">
      <div class="text-center md:text-left">
        <h1 class="text-2xl font-bold tracking-tight sm:text-3xl">
          Dashboard
        </h1>
        <p class="mt-1 text-muted">
          欢迎回来，这里是书籍、漫画、ASMR 与游戏的数据总览。
        </p>
      </div>
    </div>

    <!-- 2. 各媒体统计区域 -->
    <div :class="{ 'opacity-60': loading }" class="transition-opacity space-y-10">
      <section v-for="section in mediaSections" :key="section.key">
        <div class="mb-4 flex items-center justify-between gap-3">
          <div class="min-w-0 flex items-center gap-2.5">
            <div :class="section.iconBg" class="h-10 w-10 flex shrink-0 items-center justify-center rounded-xl">
              <div :class="[section.icon, section.color]" class="h-5 w-5" />
            </div>
            <div class="min-w-0">
              <h2 class="truncate text-lg font-bold sm:text-xl">
                {{ section.title }}
              </h2>
              <p class="truncate text-xs text-muted">
                {{ section.subtitle }}
              </p>
            </div>
          </div>
          <RouterLink
            :to="section.link"
            class="shrink-0 rounded-lg px-2.5 py-1.5 text-xs text-primary font-medium transition hover:bg-primary/10"
          >
            查看全部
          </RouterLink>
        </div>

        <div class="grid grid-cols-2 gap-3 lg:grid-cols-4 sm:gap-5">
          <div
            v-for="item in section.stats"
            :key="item.label"
            class="group relative overflow-hidden border border-base rounded-2xl bg-card p-4 shadow-sm transition duration-300 sm:p-5 hover:shadow-md hover:-translate-y-1"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="truncate text-xs text-muted font-medium sm:text-sm">
                  {{ item.label }}
                </p>
                <p class="mt-1.5 text-2xl font-extrabold tracking-tight sm:mt-2 sm:text-3xl">
                  {{ item.value }}
                </p>
                <p class="mt-1 truncate text-[11px] text-muted sm:text-xs">
                  {{ item.sub }}
                </p>
              </div>
              <!-- 图标背景装饰 -->
              <div :class="item.iconBg" class="rounded-xl p-2 sm:p-3">
                <div :class="[item.icon, item.color]" class="h-5 w-5 sm:h-6 sm:w-6" />
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>

    <!-- 3. 游戏系列 -->
    <div class="mt-10 border border-base rounded-xl bg-card shadow-sm">
      <div class="flex items-center justify-between border-b border-base px-6 py-4">
        <h3 class="flex items-center gap-2 text-lg font-semibold">
          <div i-carbon-list class="text-primary" />
          游戏系列
        </h3>
        <button class="text-xs text-primary transition hover:text-hover" @click="toggleSeries">
          <span v-if="pageSize">
            查看全部
          </span>
          <span v-else>
            收起
          </span>
        </button>
      </div>
      <ul v-if="seriesList.length" class="grid gap-1 p-2 sm:grid-cols-2">
        <li
          v-for="(series, idx) in seriesList"
          :key="idx"
          class="group flex cursor-pointer items-center justify-between rounded-lg p-3 transition hover:bg-page"
          @click="go(series.id)"
        >
          <div class="min-w-0 flex items-center gap-3">
            <div class="h-8 w-8 flex shrink-0 items-center justify-center rounded bg-input text-sm text-muted font-bold transition group-hover:bg-primary group-hover:text-text">
              {{ idx + 1 }}
            </div>
            <span class="min-w-0 truncate font-medium">{{ series.name }}</span>
          </div>
          <span class="shrink-0 border border-base rounded-full bg-input px-2.5 py-0.5 text-xs text-muted">
            {{ series.games }} 款游戏
          </span>
        </li>
      </ul>
      <div v-else class="flex flex-col items-center justify-center px-6 py-16 text-center text-muted">
        <div i-carbon-catalog class="mb-3 h-10 w-10 text-faint" />
        <p class="text-sm">
          暂无系列数据
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 如果需要微调某些特定样式 */
</style>

<route lang="yaml">
meta:
  layout: default
</route>
