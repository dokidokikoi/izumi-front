<script setup lang="ts">
import type { PathInfo } from '~/types'
import {
  ArrowDown,
  Checked,
  Clock,
  Document,
  Folder,
  Search,
} from '@element-plus/icons-vue'
import { ref } from 'vue'

defineProps<{
  item: PathInfo
  library: string
  selected: boolean
}>()

const emit = defineEmits<{
  (e: 'toggleSelect', path: string): void
  (e: 'scrape', keyword: string, path: string): void
}>()

// 展开状态放在行组件内部：展开只重渲染当前行，避免整张列表（2000+ 行）重新渲染
const expanded = ref(false)

function getName(path: string) {
  if (!path)
    return ''
  const parts = path.split(/[/\\]/)
  return parts[parts.length - 1] || path
}
</script>

<template>
  <div class="library-row">
    <div
      class="group flex items-center gap-3 px-4 py-3 transition-all sm:gap-4 hover:bg-blue-50/50 sm:px-6 sm:py-4 dark:hover:bg-blue-900/10"
      :class="{ 'bg-blue-50/30 dark:bg-blue-900/20': selected }"
    >
      <!-- 选择框 -->
      <div class="w-6 shrink-0 sm:w-10">
        <input
          type="checkbox"
          :checked="selected"
          class="h-5 w-5 border-gray-300 rounded text-blue-600 dark:border-gray-600 dark:bg-gray-800 focus:ring-blue-500"
          @change="emit('toggleSelect', item.path)"
        >
      </div>

      <!-- 游戏图标/封面占位 -->
      <div class="min-w-0 flex flex-1 items-center gap-3 sm:gap-4">
        <div class="h-11 w-11 flex shrink-0 items-center justify-center rounded-lg from-gray-100 to-gray-200 bg-gradient-to-br sm:h-12 sm:w-12 dark:from-gray-800 dark:to-gray-700">
          <el-icon :size="20" class="text-gray-500 dark:text-gray-400">
            <Folder />
          </el-icon>
        </div>
        <div class="min-w-0 flex-1">
          <div class="min-w-0 flex items-center gap-2">
            <h3 class="truncate text-gray-900 font-semibold dark:text-white" :title="getName(item.path)">
              {{ getName(item.path) }}
            </h3>
            <span v-if="!item.is_scraped" class="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] text-amber-700 font-medium sm:hidden dark:bg-amber-900/30 dark:text-amber-400">
              未入库
            </span>
            <span v-else class="shrink-0 rounded-full bg-green-50 px-2 py-0.5 text-[10px] text-green-700 font-medium sm:hidden dark:bg-green-900/30 dark:text-green-400">
              已入库
            </span>
          </div>
          <p class="truncate text-xs text-gray-400 font-mono" :title="item.path">
            {{ item.path }}
          </p>
        </div>
      </div>

      <!-- 文件数量 -->
      <div class="hidden w-48 text-center sm:block">
        <span class="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-600 font-medium dark:bg-gray-800 dark:text-gray-400">
          <el-icon :size="12">
            <Document />
          </el-icon>
          {{ item.child?.length || 0 }} 个文件
        </span>
      </div>

      <!-- 路径 -->
      <div class="hidden w-48 truncate text-center sm:block">
        <span class="text-xs text-gray-500 dark:text-gray-400">
          {{ library }}
        </span>
      </div>

      <!-- 状态 -->
      <div class="hidden w-32 text-center sm:block">
        <span v-if="!item.is_scraped" class="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs text-amber-700 font-medium dark:bg-amber-900/30 dark:text-amber-400">
          <el-icon :size="12">
            <Clock />
          </el-icon>
          未入库
        </span>
        <span v-else class="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1 text-xs text-green-700 font-medium dark:bg-green-900/30 dark:text-green-400">
          <el-icon :size="12">
            <Checked />
          </el-icon>
          已入库
        </span>
      </div>

      <!-- 操作 -->
      <div class="w-auto flex shrink-0 justify-end gap-1 sm:w-40 sm:gap-2">
        <!-- 展开文件 -->
        <el-button
          v-if="item.child && item.child.length > 0"
          size="small"
          text
          :aria-label="expanded ? '收起文件' : '展开文件'"
          @click="expanded = !expanded"
        >
          <el-icon :size="16" class="transition-transform" :class="{ 'rotate-180': expanded }">
            <ArrowDown />
          </el-icon>
        </el-button>

        <!-- 刮削按钮 -->
        <el-button type="primary" size="small" @click="emit('scrape', getName(item.path), item.path)">
          <el-icon :size="14">
            <Search />
          </el-icon>
          刮削
        </el-button>
      </div>
    </div>

    <!-- 展开的文件列表 -->
    <div v-if="expanded" class="border-t border-gray-100 bg-gray-50/50 dark:border-gray-800 dark:bg-gray-900/30">
      <div class="px-4 py-2 sm:px-6">
        <div class="grid gap-1">
          <div
            v-for="file in item.child"
            :key="file.path"
            class="flex items-center justify-between gap-2 rounded-lg px-2 py-2 transition hover:bg-white sm:px-4 dark:hover:bg-gray-800"
          >
            <div class="min-w-0 flex items-center gap-2 sm:gap-3">
              <el-icon v-if="file.is_dir" :size="16" class="shrink-0 text-yellow-500">
                <Folder />
              </el-icon>
              <el-icon v-else :size="16" class="shrink-0 text-gray-400">
                <Document />
              </el-icon>
              <span class="min-w-0 truncate text-sm text-gray-700 dark:text-gray-300" :title="getName(file.path)">
                {{ getName(file.path) }}
              </span>
            </div>
            <el-button
              type="primary"
              link
              size="small"
              class="shrink-0"
              @click="emit('scrape', getName(file.path), item.path)"
            >
              刮削此文件
            </el-button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 列表有 2000+ 行：跳过视口外行的布局/绘制，展开操作才不会触发整页重绘 */
.library-row {
  content-visibility: auto;
  contain-intrinsic-size: auto 89px;
}
</style>
