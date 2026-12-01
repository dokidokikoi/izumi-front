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
      class="group flex items-center gap-3 px-4 py-3 transition-all sm:gap-4 hover:bg-primary/8 sm:px-6 sm:py-4"
      :class="{ 'bg-primary/8': selected }"
    >
      <!-- 选择框 -->
      <div class="w-6 shrink-0 sm:w-10">
        <input
          type="checkbox"
          :checked="selected"
          class="h-5 w-5 border-base rounded accent-primary focus:ring-primary/30"
          @change="emit('toggleSelect', item.path)"
        >
      </div>

      <!-- 游戏图标/封面占位 -->
      <div class="min-w-0 flex flex-1 items-center gap-3 sm:gap-4">
        <div class="h-11 w-11 flex shrink-0 items-center justify-center rounded-lg bg-input sm:h-12 sm:w-12">
          <el-icon :size="20" class="text-muted">
            <Folder />
          </el-icon>
        </div>
        <div class="min-w-0 flex-1">
          <div class="min-w-0 flex items-center gap-2">
            <h3 class="truncate text-main font-semibold" :title="getName(item.path)">
              {{ getName(item.path) }}
            </h3>
            <span v-if="!item.is_scraped" class="shrink-0 rounded-full bg-warning/10 px-2 py-0.5 text-[10px] text-warning font-medium sm:hidden">
              未入库
            </span>
            <span v-else class="shrink-0 rounded-full bg-success/10 px-2 py-0.5 text-[10px] text-success font-medium sm:hidden">
              已入库
            </span>
          </div>
          <p class="truncate text-xs text-muted font-mono" :title="item.path">
            {{ item.path }}
          </p>
        </div>
      </div>

      <!-- 文件数量 -->
      <div class="hidden w-48 text-center sm:block">
        <span class="inline-flex items-center gap-1 rounded-full bg-input px-2.5 py-1 text-xs text-main font-medium">
          <el-icon :size="12">
            <Document />
          </el-icon>
          {{ item.child?.length || 0 }} 个文件
        </span>
      </div>

      <!-- 路径 -->
      <div class="hidden w-48 truncate text-center sm:block">
        <span class="text-xs text-muted">
          {{ library }}
        </span>
      </div>

      <!-- 状态 -->
      <div class="hidden w-32 text-center sm:block">
        <span v-if="!item.is_scraped" class="inline-flex items-center gap-1.5 rounded-full bg-warning/10 px-2.5 py-1 text-xs text-warning font-medium">
          <el-icon :size="12">
            <Clock />
          </el-icon>
          未入库
        </span>
        <span v-else class="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-xs text-success font-medium">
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
    <div v-if="expanded" class="border-t border-base bg-page">
      <div class="px-4 py-2 sm:px-6">
        <div class="grid gap-1">
          <div
            v-for="file in item.child"
            :key="file.path"
            class="flex items-center justify-between gap-2 rounded-lg px-2 py-2 transition hover:bg-card sm:px-4"
          >
            <div class="min-w-0 flex items-center gap-2 sm:gap-3">
              <el-icon v-if="file.is_dir" :size="16" class="shrink-0 text-warning">
                <Folder />
              </el-icon>
              <el-icon v-else :size="16" class="shrink-0 text-faint">
                <Document />
              </el-icon>
              <span class="min-w-0 truncate text-sm text-muted" :title="getName(file.path)">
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
