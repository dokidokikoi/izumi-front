<script setup lang="ts">
import type { AsmrWork } from '~/types'
import { CopyDocument, Refresh } from '@element-plus/icons-vue'
import { useClipboard } from '@vueuse/core'
import { ElMessage } from 'element-plus'
import { computed, ref, watch } from 'vue'
import {
  buildLinkItems,
  buildTracks,
  countFileTypes,
  formatDate,
  formatSaleCount,
  languageLabel,
} from '~/utils/asmr'

const props = defineProps<{
  works: AsmrWork[]
  reimportingId: number | null
}>()

const emit = defineEmits<{
  (e: 'reimport', work: AsmrWork): void
}>()

const selectedIndex = defineModel<number>('selectedIndex', { required: true })

const { copy } = useClipboard()

const expanded = ref(false)
const playingPath = ref<string | null>(null)

const selectedWork = computed<AsmrWork | null>(() => props.works[selectedIndex.value] ?? props.works[0] ?? null)
const tracks = computed(() => buildTracks(selectedWork.value?.work_tree))
const linkItems = computed(() => buildLinkItems(selectedWork.value?.links))
const fileCount = computed(() => countFileTypes(selectedWork.value?.work_tree))
const releaseDate = computed(() => formatDate(selectedWork.value?.release_date))
const sales = computed(() => formatSaleCount(selectedWork.value?.sale_cnt))
const hasLongDescription = computed(() => (selectedWork.value?.description?.length ?? 0) > 240)

const tabs = computed(() => {
  const labelCounts = new Map<string, number>()
  for (const work of props.works) {
    const label = languageLabel(work.Language)
    labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1)
  }
  return props.works.map((work) => {
    const base = languageLabel(work.Language)
    const duplicate = (labelCounts.get(base) ?? 0) > 1
    return {
      work,
      label: duplicate ? `${base} · ${work.rel_ids?.[0] ?? `#${work.id}`}` : base,
    }
  })
})

function copyText(text?: string | null, message = '已复制') {
  if (!text)
    return
  copy(text)
  ElMessage.success(message)
}

watch(selectedIndex, () => {
  expanded.value = false
  playingPath.value = null
})

watch(() => selectedWork.value?.id, () => {
  playingPath.value = null
})
</script>

<template>
  <div class="text-left space-y-5">
    <!-- 语言版本 -->
    <div class="flex flex-wrap gap-2">
      <button
        v-for="(tab, index) in tabs"
        :key="tab.work.id"
        type="button"
        class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition"
        :class="index === selectedIndex ? 'bg-primary text-white shadow-sm' : 'bg-input text-main hover:text-primary'"
        @click="selectedIndex = index"
      >
        {{ tab.label }}
        <span
          v-if="tab.work.path"
          class="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400"
          title="已导入本地目录"
        />
      </button>
    </div>

    <template v-if="selectedWork">
      <!-- 标题与元信息 -->
      <div class="space-y-1.5">
        <h2 class="text-lg text-main font-bold">
          {{ selectedWork.title || `版本 #${selectedWork.id}` }}
        </h2>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span v-if="releaseDate">发售 {{ releaseDate }}</span>
          <span v-if="sales">销量 {{ sales }}</span>
          <span>语言 {{ languageLabel(selectedWork.Language) }}</span>
        </div>
      </div>

      <!-- RJ 号 -->
      <div v-if="selectedWork.rel_ids?.length" class="flex flex-wrap items-center gap-1.5">
        <span class="text-xs text-faint">RJ</span>
        <button
          v-for="relId in selectedWork.rel_ids"
          :key="relId"
          type="button"
          class="rounded bg-input px-2 py-0.5 text-xs text-main font-mono transition hover:text-primary"
          title="点击复制"
          @click="copyText(relId, 'RJ 号已复制')"
        >
          {{ relId }}
        </button>
      </div>

      <!-- 外链 -->
      <div v-if="linkItems.length" class="flex flex-wrap gap-2">
        <a
          v-for="link in linkItems"
          :key="link.url"
          :href="link.url"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-2 border border-base rounded-lg bg-card px-3 py-1.5 text-sm text-main transition hover:border-primary/40 hover:text-primary"
        >
          <span class="h-5 w-5 inline-flex items-center justify-center rounded bg-gradient-to-br text-white" :class="link.iconBg">
            <el-icon :size="12">
              <component :is="link.icon" />
            </el-icon>
          </span>
          {{ link.name }}
          <span class="text-[10px] text-faint">{{ link.label }}</span>
        </a>
      </div>

      <!-- 简介 -->
      <div v-if="selectedWork.description" class="rounded-lg bg-page p-3">
        <p
          class="whitespace-pre-wrap text-sm text-main leading-relaxed"
          :class="!expanded ? 'line-clamp-[10]' : ''"
        >
          {{ selectedWork.description }}
        </p>
        <el-button
          v-if="hasLongDescription"
          link
          size="small"
          class="mt-1"
          @click="expanded = !expanded"
        >
          {{ expanded ? '收起' : '展开全部' }}
        </el-button>
      </div>

      <!-- 本地路径 -->
      <div class="border border-base rounded-lg px-3 py-2">
        <div class="flex flex-wrap items-center gap-2">
          <span class="shrink-0 text-xs text-faint">本地路径</span>
          <div class="ml-auto flex items-center gap-1">
            <el-button
              v-if="selectedWork.path"
              link
              size="small"
              :icon="CopyDocument"
              @click="copyText(selectedWork.path, '路径已复制')"
            >
              复制
            </el-button>
            <el-button
              v-if="selectedWork.path"
              type="primary"
              plain
              size="small"
              :icon="Refresh"
              :loading="reimportingId === selectedWork.id"
              :disabled="reimportingId !== null && reimportingId !== selectedWork.id"
              @click="emit('reimport', selectedWork)"
            >
              重新导入
            </el-button>
          </div>
        </div>
        <div
          class="mt-1 break-all text-xs font-mono"
          :class="selectedWork.path ? 'text-main' : 'text-faint'"
        >
          {{ selectedWork.path || '未关联本地目录' }}
        </div>
      </div>

      <!-- 在线播放 + 字幕 -->
      <div>
        <h3 class="mb-2 text-xs text-muted font-bold tracking-wider uppercase">
          试听 / 字幕
        </h3>
        <AsmrPlayer
          v-model:current-path="playingPath"
          :work-id="selectedWork.id"
          :tracks="tracks"
        />
      </div>

      <!-- 文件统计与文件树 -->
      <div>
        <div class="mb-2 flex flex-wrap items-center gap-3 text-xs text-muted">
          <span class="text-main font-semibold">文件</span>
          <span>音频 {{ fileCount.audio }}</span>
          <span>图片 {{ fileCount.image }}</span>
          <span>视频 {{ fileCount.video }}</span>
          <span>字幕 {{ fileCount.subtitle }}</span>
          <span v-if="selectedWork.path && !fileCount.total" class="text-amber-500">文件树为空，可尝试重新导入</span>
        </div>

        <div v-if="selectedWork.work_tree?.length" class="border border-base rounded-lg bg-page p-2">
          <AsmrFileTree
            :nodes="selectedWork.work_tree"
            :work-id="selectedWork.id"
            @play="playingPath = $event"
          />
        </div>
        <div v-else class="border border-base rounded-lg border-dashed px-3 py-6 text-center text-xs text-faint">
          {{ selectedWork.path ? '暂无文件树，可尝试重新导入' : '该版本尚未关联本地目录' }}
        </div>

        <p class="mt-2 text-[11px] text-faint">
          点击音轨或音频文件即可试听；图片、视频、字幕等其它文件会在新标签页打开。字幕会自动关联同名 .vtt / .srt / .ass 文件。
        </p>
      </div>
    </template>
  </div>
</template>
