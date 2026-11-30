<script setup lang="ts">
import { Monitor, Moon, Search, Sunny } from '@element-plus/icons-vue'
import { useMediaQuery } from '@vueuse/core'
import { ElMessage } from 'element-plus'
import { gameApi } from '~/apis/game'
import { useWsNotify } from '~/composables/useWsNotify'
import { loadLanguageAsync } from '~/modules/i18n'
import { useGameStore } from '~/stores/gameStore'

// 移动端侧边栏状态由父组件或全局状态控制
const emit = defineEmits<{
  (e: 'toggleCollapse'): boolean
  (e: 'toggleSidebar'): void
}>()

// i18n
const { locale } = useI18n()
const { wsState } = useWsNotify()
const isDesktop = useMediaQuery('(min-width: 768px)')

// 切换语言
async function switchLocale() {
  const newLocale = locale.value === 'en' ? 'zh-CN' : 'en'
  await loadLanguageAsync(newLocale)
  locale.value = newLocale
}

const route = useRoute()

// 判断是否在游戏列表页面
const showSearch = computed(() => route.name === '/games/')
const showEdit = computed(() => route.name === '/games/[id]' || route.name === '/games/')
const showLogo = computed(() => route.name !== '/')

// 搜索框内容
const searchQuery = ref('')

// 排序选项
const sortOptions = [
  { label: '按名称倒序', value: 'name desc' },
  { label: '按名称顺序', value: 'name asc' },
  { label: '按创建时间倒序', value: 'id desc' },
  { label: '按创建时间顺序', value: 'id asc' },
  { label: '按发售时间倒序', value: 'issue_date desc' },
  { label: '按发售时间顺序', value: 'issue_date asc' },
]

const gameStore = useGameStore()

const currentThemeOption = computed(() => (
  themeOptions.find(option => option.value === currentTheme.value) ?? themeOptions[0]!
))

const themeIconMap = {
  'light': Sunny,
  'dark': Moon,
  'tokyo-night': Monitor,
}
const currentThemeIcon = computed(() => themeIconMap[currentTheme.value] ?? Sunny)

function onMenuClick() {
  if (isDesktop.value)
    emit('toggleCollapse')
  else
    emit('toggleSidebar')
}

function cycleTheme() {
  const index = themeOptions.findIndex(option => option.value === currentTheme.value)
  const next = themeOptions[(index + 1) % themeOptions.length]!
  toggleTheme(next.value)
}

function handleEnter(e: KeyboardEvent) {
  gameStore.triggerSearch()
  gameStore.searchQuery = (e.target as HTMLInputElement).value
}

function selectSort(option: string) {
  gameStore.setSort(option)
}

function downloadGameInfo() {
  const id = route.params?.id
  if (!id) {
    gameApi.downloadAll().then(() => {
      ElMessage.success('succeeded')
    })
  }
  else if (typeof id === 'string') {
    gameApi.download(Number(id)).then(() => {
      ElMessage.success('succeeded')
    })
  }
}

function showSakura() {
  for (const k of ['樱', '桜', 'Sakura', 'サクラ', 'さくら']) {
    if (gameStore.gameName.includes(k)) {
      return true
    }
  }
  return false
}
</script>

<template>
  <header
    class="relative z-100 bg-white shadow-md dark:bg-gray-900"
    un-border="b gray-100 dark:gray-700"
  >
    <SakuraTree v-if="showSakura()" tree-position="left" />

    <div class="h-14 flex items-center gap-1 px-2 md:h-16 md:gap-3 md:px-6">
      <!-- 左侧：菜单 / Logo / 桌面搜索 -->
      <div class="min-w-0 flex flex-1 items-center gap-1 md:gap-2">
        <button
          class="shrink-0 rounded p-2 transition hover:bg-gray-100 dark:hover:bg-gray-800"
          aria-label="切换菜单"
          @click="onMenuClick"
        >
          <div i-carbon-menu class="h-5 w-5 md:h-6 md:w-6" />
        </button>

        <img v-show="showLogo" src="/pwa-192x192.png" alt="Logo" class="h-7 w-7 shrink-0 md:h-8 md:w-8">
        <span class="truncate text-lg font-900 md:text-1.4rem">Izumi</span>

        <!-- 桌面搜索 -->
        <div v-if="showSearch" class="mx-4 hidden max-w-lg flex-1 md:block">
          <el-input
            v-model="searchQuery"
            placeholder="搜索游戏..."
            clearable
            @keydown.enter="handleEnter"
          />
        </div>
      </div>

      <!-- 右侧功能区 -->
      <div class="ml-auto flex shrink-0 items-center gap-0.5 md:gap-2">
        <template v-if="showSearch">
          <el-dropdown placement="bottom-end">
            <button
              class="rounded p-2 transition hover:bg-gray-100 dark:hover:bg-gray-800"
              aria-label="排序"
            >
              <div i-carbon-filter class="h-5 w-5" />
            </button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  v-for="option in sortOptions"
                  :key="option.value"
                  @click="selectSort(option.value)"
                >
                  {{ option.label }}
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>

          <button
            class="rounded p-2 transition hover:bg-gray-100 dark:hover:bg-gray-800"
            aria-label="高级筛选"
            @click="gameStore.showAdvanced = !gameStore.showAdvanced"
          >
            <div i-carbon-add-alt class="h-5 w-5" />
          </button>
        </template>

        <button
          v-if="showEdit"
          class="rounded p-2 transition hover:bg-gray-100 dark:hover:bg-gray-800"
          title="下载元数据"
          aria-label="下载元数据"
          @click="downloadGameInfo()"
        >
          <div i-carbon-download class="h-5 w-5" />
        </button>

        <!-- 桌面主题切换 -->
        <div class="hidden items-center gap-1 md:flex">
          <button
            v-for="t in themeOptions"
            :key="t.value"
            class="btn-text text-sm"
            :class="currentTheme === t.value ? 'text-primary font-bold' : 'text-muted'"
            @click="toggleTheme(t.value)"
          >
            <el-icon :size="14" class="mr-1">
              <component :is="themeIconMap[t.value]" />
            </el-icon>
            {{ t.label }}
          </button>
        </div>

        <!-- 移动端主题切换（循环） -->
        <button
          class="rounded p-2 text-main transition md:hidden hover:bg-gray-100 dark:hover:bg-gray-800"
          :title="`主题：${currentThemeOption.label}`"
          aria-label="切换主题"
          @click="cycleTheme"
        >
          <el-icon :size="20">
            <component :is="currentThemeIcon" />
          </el-icon>
        </button>

        <!-- 语言切换 -->
        <button
          class="rounded px-2 py-1.5 text-sm transition-colors hover:bg-gray-100 dark:hover:bg-gray-800"
          @click="switchLocale"
        >
          <span class="hidden md:inline">{{ locale === 'en' ? 'EN' : '中文' }}</span>
          <span class="md:hidden">{{ locale === 'en' ? 'EN' : '中' }}</span>
        </button>

        <div v-if="wsState === 1" i="carbon-connection-signal" class="h-4 w-4 color-green" />
        <div v-else i="carbon-connection-signal-off" class="h-4 w-4 color-red" />
      </div>
    </div>

    <!-- 移动端游戏搜索 -->
    <div v-if="showSearch" class="border-t border-gray-100 px-3 pb-2 pt-2 md:hidden dark:border-gray-700">
      <el-input
        v-model="searchQuery"
        placeholder="搜索游戏..."
        clearable
        @keydown.enter="handleEnter"
      >
        <template #prefix>
          <el-icon><Search /></el-icon>
        </template>
      </el-input>
    </div>
  </header>
</template>
