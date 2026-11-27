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
      class="group flex items-center gap-4 px-6 py-4 transition-all hover:bg-blue-50/50 dark:hover:bg-blue-900/10"
      :class="{ 'bg-blue-50/30 dark:bg-blue-900/20': selected }"
    >
      <!-- 选择框 -->
      <div class="w-10">
        <input
          type="checkbox"
          :checked="selected"
          class="h-4 w-4 border-gray-300 rounded text-blue-600 dark:border-gray-600 dark:bg-gray-800 focus:ring-blue-500"
          @change="emit('toggleSelect', item.path)"
        >
      </div>

      <!-- 游戏图标/封面占位 -->
      <div class="flex flex-1 items-center gap-4">
        <div class="h-12 w-12 flex shrink-0 items-center justify-center rounded-lg from-gray-100 to-gray-200 bg-gradient-to-br dark:from-gray-800 dark:to-gray-700">
          <el-icon :size="20" class="text-gray-500 dark:text-gray-400">
            <Folder />
          </el-icon>
        </div>
        <div>
          <h3 class="text-gray-900 font-semibold dark:text-white">
            {{ getName(item.path) }}
          </h3>
          <p class="text-xs text-gray-400 font-mono">
            {{ item.path }}
          </p>
        </div>
      </div>

      <!-- 文件数量 -->
      <div class="w-48 text-center">
        <span class="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-600 font-medium dark:bg-gray-800 dark:text-gray-400">
          <el-icon :size="12">
            <Document />
          </el-icon>
          {{ item.child?.length || 0 }} 个文件
        </span>
      </div>

      <!-- 路径 -->
      <div class="w-48 text-center">
        <span class="text-xs text-gray-500 dark:text-gray-400">
          {{ library }}
        </span>
      </div>

      <!-- 状态 -->
      <div class="w-32 text-center">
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
      <div class="w-40 flex justify-end gap-2">
        <!-- 展开文件 -->
        <el-button
          v-if="item.child && item.child.length > 0"
          size="small"
          text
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
      <div class="px-6 py-2">
        <div class="grid gap-1">
          <div
            v-for="file in item.child"
            :key="file.path"
            class="flex items-center justify-between rounded-lg px-4 py-2 transition hover:bg-white dark:hover:bg-gray-800"
          >
            <div class="flex items-center gap-3">
              <el-icon v-if="file.is_dir" :size="16" class="text-yellow-500">
                <Folder />
              </el-icon>
              <el-icon v-else :size="16" class="text-gray-400">
                <Document />
              </el-icon>
              <span class="text-sm text-gray-700 dark:text-gray-300">
                {{ getName(file.path) }}
              </span>
            </div>
            <el-button
              type="primary"
              link
              size="small"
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
