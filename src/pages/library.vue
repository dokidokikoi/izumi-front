<script setup lang="ts">
import type { PathInfo } from '~/types'
import {
  Check,
  Folder,
  FolderOpened,
  Refresh,
  Search,
  Star,
} from '@element-plus/icons-vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { libraryApi, policyApi } from '~/apis/game'

defineOptions({ name: 'LibraryScanPage' })

const router = useRouter()
const libraries = ref<PathInfo[]>([])
const loading = ref(false)
const gameLibrary = ref<string[]>([])
const selectedGameLibrary = ref('')
const searchKeyword = ref('')

// 批量选择
const selectedItems = ref<Set<string>>(new Set())
const isAllSelected = computed(() => libraries.value.length > 0 && libraries.value.every(item => selectedItems.value.has(item.path)))
const selectedCount = computed(() => selectedItems.value.size)

// 获取文件名/文件夹名
function getName(path: string) {
  if (!path)
    return ''
  const parts = path.split(/[/\\]/)
  return parts[parts.length - 1] || path
}

// 跳转刮削页面
function goToScrape(keyword: string, path: string) {
  router.push({
    path: '/scrap',
    query: { keyword, path },
  })
}

// 批量刮削
function batchScrape() {
  if (selectedItems.value.size === 0)
    return
  const items = Array.from(selectedItems.value)
  // 使用第一个项目的路径，多个项目可在刮削页面处理
  const firstItem = libraries.value.find(item => item.path === items[0])
  if (firstItem) {
    router.push({
      path: '/scrap',
      query: {
        keyword: searchKeyword.value || '',
        path: firstItem.path,
        batch: items.join(','),
      },
    })
  }
}

// 全选/取消全选
function toggleSelectAll() {
  if (isAllSelected.value) {
    selectedItems.value.clear()
  }
  else {
    libraries.value.forEach(item => selectedItems.value.add(item.path))
  }
}

// 切换单项选择
function toggleItem(path: string) {
  if (selectedItems.value.has(path)) {
    selectedItems.value.delete(path)
  }
  else {
    selectedItems.value.add(path)
  }
}

// 过滤后的列表
const filteredLibraries = computed(() => {
  if (!searchKeyword.value)
    return libraries.value
  const keyword = searchKeyword.value.toLowerCase()
  return libraries.value.filter(item => getName(item.path).toLowerCase().includes(keyword))
})

const libraryNoScrap = ref(true)
// 获取列表数据
function list(path: string, attempt = 0) {
  if (!path)
    return
  // 后端首次扫描路径时缓存尚未预热，会返回 null，稍后重试
  libraryApi.ls(path, libraryNoScrap.value)
    .then((res) => {
      const data = res.data.list
      if (!data && attempt < 3) {
        setTimeout(() => list(path, attempt + 1), 500)
        return
      }
      libraries.value = (data ?? []).filter((e: PathInfo) => e.is_dir)
    })
    .finally(() => {
      loading.value = false
    })
}

// 初始化
onMounted(() => {
  const noScrap = localStorage.getItem('libraryNoScrap')
  if (noScrap !== null) {
    libraryNoScrap.value = noScrap === 'true'
  }
  policyApi.get().then((res) => {
    const systemConfig = Object.entries(res.data).find(([k]) => k === 'system')
    if (systemConfig) {
      const config = JSON.parse(systemConfig[1] as string)
      gameLibrary.value = config.game_library || []
      if (gameLibrary.value.length > 0) {
        if (!selectedGameLibrary.value || !gameLibrary.value.includes(selectedGameLibrary.value)) {
          selectedGameLibrary.value = gameLibrary.value[0]
        }
      }
    }
    if (selectedGameLibrary.value) {
      list(selectedGameLibrary.value)
    }
  })
})

// 监听变化
watch(() => libraryNoScrap.value, (newVal) => {
  localStorage.setItem('libraryNoScrap', String(newVal))
  list(selectedGameLibrary.value)
})
watch(() => selectedGameLibrary.value, (newVal) => {
  if (newVal) {
    list(newVal)
  }
})
</script>

<template>
  <div class="min-h-screen from-gray-50 to-gray-100 bg-gradient-to-br dark:from-[#0f1216] dark:to-[#14181d]">
    <!-- 顶部工具栏 -->
    <div class="border-b border-gray-200 bg-white/95 px-3 py-3 shadow-sm backdrop-blur-md md:sticky md:top-0 md:z-40 dark:border-gray-700 dark:bg-gray-900/95 md:px-6 md:py-4">
      <div class="mx-auto max-w-7xl">
        <div class="flex flex-wrap items-center gap-3 md:gap-6">
          <!-- Logo / 标题 -->
          <div class="flex shrink-0 items-center gap-3">
            <div class="h-11 w-11 flex items-center justify-center rounded-xl from-blue-500 to-indigo-600 bg-gradient-to-br shadow-lg">
              <el-icon :size="24" class="text-white">
                <FolderOpened />
              </el-icon>
            </div>
            <div>
              <h1 class="text-xl text-gray-900 font-extrabold dark:text-white">
                媒体库扫描
              </h1>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                发现并刮削本地游戏
              </p>
            </div>
          </div>

          <!-- 分隔线 -->
          <div class="hidden h-8 w-px bg-gray-200 sm:block dark:bg-gray-700" />

          <!-- 搜索框 -->
          <div class="relative order-last w-full sm:order-none sm:max-w-md sm:flex-1">
            <el-icon :size="18" class="absolute left-3 top-1/2 text-gray-400 -translate-y-1/2">
              <Search />
            </el-icon>
            <input
              v-model="searchKeyword"
              type="text"
              placeholder="搜索游戏名称..."
              class="w-full border border-gray-200 rounded-lg bg-gray-50 py-2.5 pl-10 pr-4 text-sm outline-none transition-all dark:border-gray-700 focus:border-blue-500 dark:bg-gray-800 focus:bg-white dark:text-gray-200 focus:ring-2 focus:ring-blue-500/20"
            >
          </div>

          <!-- 库选择 -->
          <el-select
            v-model="selectedGameLibrary"
            placeholder="选择库"
            popper-class="library-select-popper"
            class="w-full sm:w-48"
          >
            <template #prefix>
              <el-icon><Folder /></el-icon>
            </template>
            <el-option v-for="lib in gameLibrary" :key="lib" :label="lib" :value="lib" />
          </el-select>

          <!-- 刷新 -->
          <el-button circle :icon="Refresh" :loading="loading" @click="list(selectedGameLibrary)" />

          <!-- 过滤开关 -->
          <div class="flex items-center gap-2 border border-gray-200 rounded-lg bg-gray-50 px-3 py-1.5 dark:border-gray-700 dark:bg-gray-800">
            <span class="text-xs text-gray-500 dark:text-gray-400">仅未入库</span>
            <el-switch v-model="libraryNoScrap" size="small" />
          </div>
        </div>
      </div>
    </div>

    <!-- 内容区域 -->
    <div class="mx-auto max-w-7xl px-3 py-4 md:px-6 md:py-6">
      <!-- 批量操作栏 -->
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2 md:gap-4">
          <label class="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-800">
            <input
              type="checkbox"
              :checked="isAllSelected"
              class="h-4 w-4 border-gray-300 rounded text-blue-600 dark:border-gray-600 dark:bg-gray-800 focus:ring-blue-500"
              @change="toggleSelectAll"
            >
            <span class="text-sm text-gray-700 font-medium dark:text-gray-300">
              全选
            </span>
          </label>
          <span v-if="selectedCount > 0" class="flex items-center gap-2 text-sm text-blue-600 dark:text-blue-400">
            <el-icon :size="16">
              <Check />
            </el-icon>
            已选择 {{ selectedCount }} 项
          </span>
        </div>
        <el-button
          v-if="selectedCount > 0"
          type="primary"
          :icon="Search"
          @click="batchScrape"
        >
          批量刮削
        </el-button>
      </div>

      <!-- 列表区域 -->
      <div class="rounded-2xl bg-white shadow-xl dark:bg-gray-900 dark:shadow-gray-900/50">
        <!-- 加载状态 -->
        <div v-if="loading" class="flex flex-col items-center justify-center py-32">
          <div class="mb-4 h-12 w-12 animate-spin border-4 border-gray-200 border-t-blue-500 rounded-full" />
          <p class="text-sm text-gray-500 dark:text-gray-400">
            正在扫描目录...
          </p>
        </div>

        <!-- 空状态 -->
        <div v-else-if="filteredLibraries.length === 0" class="flex flex-col items-center justify-center py-32">
          <div class="mb-4 h-24 w-24 flex items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800">
            <el-icon :size="48" class="text-gray-400 dark:text-gray-600">
              <Folder />
            </el-icon>
          </div>
          <p class="text-lg text-gray-600 font-medium dark:text-gray-400">
            {{ searchKeyword ? '未找到匹配的项目' : '没有发现未入库的游戏' }}
          </p>
          <p v-if="!searchKeyword" class="mt-1 text-sm text-gray-400 dark:text-gray-500">
            所有游戏可能已经完成刮削
          </p>
        </div>

        <!-- 列表 -->
        <div v-else>
          <!-- 表头（移动端隐藏，行内以卡片形式展示） -->
          <div class="hidden items-center gap-4 border-b border-gray-100 px-6 py-3 text-xs text-gray-500 font-semibold tracking-wider uppercase sm:flex dark:border-gray-800 dark:text-gray-400">
            <div class="w-10" />
            <div class="flex-1">
              游戏名称
            </div>
            <div class="w-48 text-center">
              文件数量
            </div>
            <div class="w-48 text-center">
              路径
            </div>
            <div class="w-32 text-center">
              状态
            </div>
            <div class="w-40 text-right">
              操作
            </div>
          </div>

          <!-- 列表项 -->
          <div class="divide-y divide-gray-100 dark:divide-gray-800">
            <LibraryRow
              v-for="item in filteredLibraries"
              :key="item.path"
              :item="item"
              :library="selectedGameLibrary"
              :selected="selectedItems.has(item.path)"
              @toggle-select="toggleItem"
              @scrape="goToScrape"
            />
          </div>
        </div>

        <!-- 底部统计栏 -->
        <div v-if="filteredLibraries.length > 0" class="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-4 py-3 text-sm dark:border-gray-800 md:px-6">
          <span class="text-gray-500 dark:text-gray-400">
            共找到 <span class="text-gray-700 font-semibold dark:text-gray-300">{{ filteredLibraries.length }}</span> 个未入库的游戏
          </span>
          <div class="flex items-center gap-2 text-gray-400">
            <el-icon :size="14">
              <Star />
            </el-icon>
            <span>支持批量刮削</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style>
/* 库选择下拉：柔和的展开动画 + 与页面一致的圆角样式（popper 挂载到 body，需全局样式） */
.library-select-popper.el-zoom-in-top-enter-active,
.library-select-popper.el-zoom-in-top-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  transform-origin: center top;
}

.library-select-popper.el-zoom-in-top-enter-from,
.library-select-popper.el-zoom-in-top-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.98);
}

.library-select-popper.el-popper {
  border-radius: 0.75rem;
  border-color: theme('colors.gray.200');
  box-shadow:
    0 12px 32px -8px rgb(15 23 42 / 18%),
    0 2px 8px -2px rgb(15 23 42 / 8%);
}

.dark .library-select-popper.el-popper {
  border-color: theme('colors.gray.700');
  box-shadow: 0 12px 32px -8px rgb(0 0 0 / 50%);
}

.library-select-popper .el-select-dropdown__list {
  padding: 4px;
}

.library-select-popper .el-select-dropdown__item {
  max-width: 420px;
  height: auto;
  padding: 8px 32px 8px 12px;
  border-radius: 0.5rem;
  font-size: 13px;
  line-height: 1.4;
}

.library-select-popper .el-select-dropdown__item.is-hovering {
  background-color: theme('colors.gray.100');
}

.library-select-popper .el-select-dropdown__item.is-selected {
  background-color: theme('colors.blue.50');
}

.dark .library-select-popper .el-select-dropdown__item.is-hovering {
  background-color: theme('colors.gray.700');
}

.dark .library-select-popper .el-select-dropdown__item.is-selected {
  background-color: rgb(30 58 138 / 30%);
}
</style>

<style scoped>
:deep(.el-select__wrapper) {
  background-color: transparent;
  box-shadow: 0 0 0 1px theme('colors.gray.200') inset;
  border-radius: 0.5rem;
}

.dark :deep(.el-select__wrapper) {
  box-shadow: 0 0 0 1px theme('colors.gray.700') inset;
}

:deep(.el-button) {
  border-radius: 0.375rem;
}

:deep(.el-button--primary) {
  background: linear-gradient(135deg, theme('colors.blue.500'), theme('colors.indigo.500'));
  border: none;
}

:deep(.el-button--primary:hover) {
  background: linear-gradient(135deg, theme('colors.blue.600'), theme('colors.indigo.600'));
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(59, 130, 246, 0.4);
}

:deep(.el-switch.is-checked) {
  --el-switch-on-color: theme('colors.blue.500');
}
</style>

<route lang="yaml">
meta:
  layout: default
</route>
