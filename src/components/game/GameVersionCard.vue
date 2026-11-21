<script setup lang="ts">
import type { GameInstance } from '~/types'
import { Box, CopyDocument, Plus } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { languageEnum } from '~/config/enum'
import { iconMap } from '~/config/icon'

const props = defineProps<{
  gameIns: GameInstance[]
  showEdit: boolean
}>()

const emit = defineEmits<{
  (e: 'addIns'): void
}>()

const editGameIns = defineModel<GameInstance[]>('editGameIns', { required: true })

const selectedIdx = ref(0)
const list = computed(() => (props.showEdit ? editGameIns.value : props.gameIns) ?? [])
const current = computed<GameInstance | null>(() => list.value[selectedIdx.value] ?? null)

const platformList = computed(() => current.value?.platform ?? [])
const languageList = computed(() => current.value?.language ?? [])

watch(() => list.value.length, (len) => {
  if (selectedIdx.value >= len)
    selectedIdx.value = 0
})

const { copy } = useClipboard()

function copyPath(path?: string) {
  if (!path)
    return
  copy(path)
  ElMessage.success('路径已复制')
}

function versionLabel(ins: GameInstance, idx: number) {
  return ins.version?.trim() || `版本 ${idx + 1}`
}

function formatSize(size?: string | number | null) {
  const n = Number(size)
  if (!Number.isFinite(n) || n <= 0)
    return '-'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = n
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`
}

function formatDate(date?: string | null) {
  return date?.slice(0, 10) || '-'
}
</script>

<template>
  <div class="rounded-2xl bg-white/80 p-5 text-left shadow-sm backdrop-blur-sm dark:bg-gray-800/60">
    <!-- 标题栏 -->
    <div class="mb-4 flex flex-wrap items-center gap-2.5">
      <div class="rounded-lg from-rose-500 to-pink-500 bg-gradient-to-br p-1.5">
        <el-icon :size="15" class="text-white">
          <Box />
        </el-icon>
      </div>
      <h4 class="text-xs text-gray-400 font-bold tracking-wider uppercase dark:text-gray-500">
        游戏版本
      </h4>
      <span v-if="list.length" class="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500 font-semibold dark:bg-gray-700 dark:text-gray-300">
        {{ list.length }}
      </span>
      <el-button
        v-if="showEdit"
        type="primary"
        plain
        size="small"
        :icon="Plus"
        class="ml-auto"
        @click="emit('addIns')"
      >
        添加资源
      </el-button>
    </div>

    <!-- 空状态 -->
    <div v-if="!list.length" class="flex flex-col items-center justify-center border border-gray-200 rounded-xl border-dashed py-8 text-gray-300 dark:border-gray-700 dark:text-gray-600">
      <div i="carbon-data-base" class="mb-2 h-10 w-10" />
      <span class="text-sm">暂无游戏资源</span>
    </div>

    <template v-else>
      <!-- 版本切换 -->
      <div class="mb-4 flex flex-wrap gap-2">
        <button
          v-for="(ins, idx) in list"
          :key="ins.id ?? idx"
          type="button"
          class="rounded-full px-3 py-1 text-xs font-semibold transition-all focus-visible:outline-2 focus-visible:outline-rose-500"
          :class="idx === selectedIdx
            ? 'from-rose-500 to-pink-500 bg-gradient-to-r text-white shadow-md shadow-rose-500/25'
            : 'bg-gray-100 text-gray-500 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'"
          @click="selectedIdx = idx"
        >
          {{ versionLabel(ins, idx) }}
        </button>
      </div>

      <!-- 版本详情 -->
      <div v-if="current" class="border border-gray-100 rounded-xl bg-gray-50/60 p-4 dark:border-gray-700/60 dark:bg-gray-900/30">
        <div class="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
          <!-- 路径 -->
          <div class="sm:col-span-2">
            <div class="mb-1 flex items-center gap-2">
              <span class="text-xs text-gray-400 dark:text-gray-500">游戏路径</span>
              <button
                v-if="!showEdit && current.path"
                type="button"
                class="flex items-center gap-1 text-xs text-blue-500 transition-colors dark:text-blue-400 hover:text-blue-600 dark:hover:text-blue-300"
                @click="copyPath(current.path)"
              >
                <el-icon :size="12">
                  <CopyDocument />
                </el-icon>
                复制
              </button>
            </div>
            <el-input v-if="showEdit" v-model="current.path" size="small" placeholder="游戏路径" />
            <code v-else class="block break-all rounded-lg bg-white px-3 py-2 text-xs text-gray-600 font-mono dark:bg-gray-800 dark:text-gray-300">
              {{ current.path || '-' }}
            </code>
          </div>

          <!-- 版本名 -->
          <div>
            <span class="mb-1 block text-xs text-gray-400 dark:text-gray-500">版本名</span>
            <el-input v-if="showEdit" v-model="current.version" size="small" placeholder="版本名" />
            <span v-else class="text-sm text-gray-700 font-medium dark:text-gray-200">{{ current.version || '-' }}</span>
          </div>

          <!-- 大小 -->
          <div>
            <span class="mb-1 block text-xs text-gray-400 dark:text-gray-500">大小</span>
            <span class="text-sm text-gray-700 font-medium dark:text-gray-200">{{ formatSize(current.size) }}</span>
          </div>

          <!-- 添加时间 -->
          <div>
            <span class="mb-1 block text-xs text-gray-400 dark:text-gray-500">添加时间</span>
            <span class="text-sm text-gray-700 font-medium dark:text-gray-200">{{ formatDate(current.created_at) }}</span>
          </div>

          <!-- 平台 -->
          <div v-if="platformList.length">
            <span class="mb-1 block text-xs text-gray-400 dark:text-gray-500">平台</span>
            <div class="flex flex-wrap items-center gap-2">
              <span v-for="p in platformList" :key="p" class="flex items-center gap-1 text-sm text-gray-700 dark:text-gray-200">
                <span v-if="iconMap[p]" :class="iconMap[p]" class="h-4 w-4" />
                <span class="text-xs">{{ p }}</span>
              </span>
            </div>
          </div>

          <!-- 语言 -->
          <div v-if="languageList.length">
            <span class="mb-1 block text-xs text-gray-400 dark:text-gray-500">语言</span>
            <div class="flex flex-wrap gap-1">
              <span v-for="l in languageList" :key="l" class="rounded-full bg-white px-2 py-0.5 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                {{ languageEnum[l] || l }}
              </span>
            </div>
          </div>

          <!-- 备注 -->
          <div class="sm:col-span-2">
            <span class="mb-1 block text-xs text-gray-400 dark:text-gray-500">备注</span>
            <el-input v-if="showEdit" v-model="current.comment" size="small" placeholder="备注" />
            <span v-else class="text-sm text-gray-700 dark:text-gray-200">{{ current.comment || '—' }}</span>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
