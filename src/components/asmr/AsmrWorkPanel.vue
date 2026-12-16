<script setup lang="ts">
import type { AsmrWork } from '~/types'
import {
  CopyDocument,
  Document,
  FolderOpened,
  Headset,
  Picture,
  Refresh,
  Tickets,
  VideoCamera,
} from '@element-plus/icons-vue'
import { useClipboard } from '@vueuse/core'
import { ElMessage } from 'element-plus'
import { computed, ref, watch } from 'vue'
import { useAsmrPlayerStore } from '~/stores/asmrPlayer'
import {
  buildLinkItems,
  buildTracks,
  countFileTypes,
  formatDate,
  formatSaleCount,
  languageLabel,
} from '~/utils/asmr'

const props = defineProps<{
  asmrId: number
  works: AsmrWork[]
  reimportingId: number | null
  cover?: string
}>()

const emit = defineEmits<{
  (e: 'reimport', work: AsmrWork): void
}>()

const selectedIndex = defineModel<number>('selectedIndex', { required: true })

const { copy } = useClipboard()
const player = useAsmrPlayerStore()

const expanded = ref(false)

const selectedWork = computed<AsmrWork | null>(() => props.works[selectedIndex.value] ?? props.works[0] ?? null)
const tracks = computed(() => buildTracks(selectedWork.value?.work_tree))
// 只有当前版本正是全局播放器所属作品时才高亮
const playingPath = computed(() => (
  player.workId === selectedWork.value?.id ? player.currentPath : null
))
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

function playFile(path: string) {
  const work = selectedWork.value
  if (!work)
    return
  player.playTrack({
    asmrId: props.asmrId,
    workId: work.id,
    title: work.title,
    cover: props.cover,
    tracks: tracks.value,
    path,
  })
}

watch(selectedIndex, () => {
  expanded.value = false
})
</script>

<template>
  <div class="text-left space-y-5">
    <!-- 语言版本 -->
    <div class="max-w-full inline-flex flex-wrap items-center gap-1 border border-base rounded-2xl bg-page/60 p-1">
      <button
        v-for="(tab, index) in tabs"
        :key="tab.work.id"
        type="button"
        class="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm transition-all"
        :class="index === selectedIndex
          ? 'asmr-tab-active shadow-md shadow-primary/20'
          : 'text-main hover:bg-card hover:text-primary'"
        @click="selectedIndex = index"
      >
        <span
          class="h-1.5 w-1.5 rounded-full"
          :class="index === selectedIndex ? 'bg-text/80' : (tab.work.path ? 'bg-success' : 'bg-strong')"
          :title="tab.work.path ? '已导入本地目录' : ''"
        />
        {{ tab.label }}
      </button>
    </div>

    <template v-if="selectedWork">
      <!-- 标题与元信息 -->
      <div class="space-y-1.5">
        <h2 class="text-xl text-main font-bold leading-snug">
          {{ selectedWork.title || `版本 #${selectedWork.id}` }}
        </h2>
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span v-if="releaseDate" class="rounded-md bg-page/60 px-2 py-0.5 text-muted">发售 {{ releaseDate }}</span>
          <span v-if="sales" class="rounded-md bg-page/60 px-2 py-0.5 text-muted">销量 {{ sales }}</span>
          <span class="rounded-md bg-primary/8 px-2 py-0.5 text-primary">语言 {{ languageLabel(selectedWork.Language) }}</span>
        </div>
      </div>

      <!-- RJ 号 -->
      <div v-if="selectedWork.rel_ids?.length" class="flex flex-wrap items-center gap-1.5">
        <span class="text-xs text-muted">RJ</span>
        <button
          v-for="relId in selectedWork.rel_ids"
          :key="relId"
          type="button"
          class="border border-base rounded-md bg-page/60 px-2 py-0.5 text-xs text-main font-mono transition hover:border-primary/40 hover:text-primary"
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
          class="group inline-flex items-center gap-2 border border-base rounded-xl bg-card px-3 py-2 text-sm text-main transition-all hover:border-primary/40 hover:shadow-md hover:-translate-y-0.5"
        >
          <span class="h-6 w-6 inline-flex items-center justify-center rounded-lg bg-gradient-to-br text-white shadow-sm" :class="link.iconBg">
            <el-icon :size="13">
              <component :is="link.icon" />
            </el-icon>
          </span>
          <span class="flex flex-col leading-tight">
            <span class="transition-colors group-hover:text-primary">{{ link.name }}</span>
            <span class="text-[10px] text-muted">{{ link.label }}</span>
          </span>
        </a>
      </div>

      <!-- 简介 -->
      <div v-if="selectedWork.description" class="border border-base rounded-2xl bg-page/50 p-4">
        <div class="mb-2 flex items-center gap-2">
          <div class="h-6 w-6 flex items-center justify-center rounded-lg bg-primary/10 text-primary">
            <el-icon :size="13">
              <Document />
            </el-icon>
          </div>
          <span class="text-xs text-main font-semibold">简介</span>
        </div>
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
          class="mt-2"
          @click="expanded = !expanded"
        >
          {{ expanded ? '收起' : '展开全部' }}
        </el-button>
      </div>

      <!-- 本地路径 -->
      <div class="border border-base rounded-2xl bg-card p-3">
        <div class="flex flex-wrap items-center gap-2">
          <div class="h-7 w-7 flex items-center justify-center rounded-lg bg-input text-muted">
            <el-icon :size="14">
              <FolderOpened />
            </el-icon>
          </div>
          <span class="text-xs text-main font-semibold">本地路径</span>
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
          class="mt-2 break-all rounded-lg bg-page/60 px-2.5 py-1.5 text-[11px] font-mono"
          :class="selectedWork.path ? 'text-main' : 'text-muted'"
        >
          {{ selectedWork.path || '未关联本地目录' }}
        </div>
      </div>

      <!-- 在线播放 + 字幕 -->
      <div>
        <div class="mb-2 flex items-center gap-2">
          <div class="h-6 w-6 flex items-center justify-center rounded-lg bg-primary/10 text-primary">
            <el-icon :size="13">
              <Headset />
            </el-icon>
          </div>
          <h3 class="text-xs text-main font-semibold">
            试听 / 字幕
          </h3>
        </div>
        <AsmrPlayer
          :asmr-id="asmrId"
          :work-id="selectedWork.id"
          :title="selectedWork.title"
          :tracks="tracks"
          :cover="cover"
        />
      </div>

      <!-- 文件统计与文件树 -->
      <div>
        <div class="mb-2 flex flex-wrap items-center gap-2">
          <div class="h-6 w-6 flex items-center justify-center rounded-lg bg-input text-muted">
            <el-icon :size="13">
              <FolderOpened />
            </el-icon>
          </div>
          <h3 class="text-xs text-main font-semibold">
            文件
          </h3>
          <span v-if="selectedWork.path && !fileCount.total" class="text-[11px] text-amber-500">文件树为空，可尝试重新导入</span>
        </div>

        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div class="flex items-center gap-2 border border-base rounded-xl bg-card px-2.5 py-2">
            <span class="h-7 w-7 flex items-center justify-center rounded-lg bg-primary/10 text-primary">
              <el-icon :size="14"><Headset /></el-icon>
            </span>
            <span class="flex flex-col leading-tight">
              <span class="text-[10px] text-muted">音频</span>
              <span class="text-sm text-main font-semibold">{{ fileCount.audio }}</span>
            </span>
          </div>
          <div class="flex items-center gap-2 border border-base rounded-xl bg-card px-2.5 py-2">
            <span class="h-7 w-7 flex items-center justify-center rounded-lg bg-pink-500/10 text-pink-500">
              <el-icon :size="14"><Picture /></el-icon>
            </span>
            <span class="flex flex-col leading-tight">
              <span class="text-[10px] text-muted">图片</span>
              <span class="text-sm text-main font-semibold">{{ fileCount.image }}</span>
            </span>
          </div>
          <div class="flex items-center gap-2 border border-base rounded-xl bg-card px-2.5 py-2">
            <span class="h-7 w-7 flex items-center justify-center rounded-lg bg-violet-500/10 text-violet-500">
              <el-icon :size="14"><VideoCamera /></el-icon>
            </span>
            <span class="flex flex-col leading-tight">
              <span class="text-[10px] text-muted">视频</span>
              <span class="text-sm text-main font-semibold">{{ fileCount.video }}</span>
            </span>
          </div>
          <div class="flex items-center gap-2 border border-base rounded-xl bg-card px-2.5 py-2">
            <span class="h-7 w-7 flex items-center justify-center rounded-lg bg-sky-500/10 text-sky-500">
              <el-icon :size="14"><Tickets /></el-icon>
            </span>
            <span class="flex flex-col leading-tight">
              <span class="text-[10px] text-muted">字幕</span>
              <span class="text-sm text-main font-semibold">{{ fileCount.subtitle }}</span>
            </span>
          </div>
        </div>

        <div v-if="selectedWork.work_tree?.length" class="mt-2 border border-base rounded-2xl bg-page/50 p-2">
          <AsmrFileTree
            :nodes="selectedWork.work_tree"
            :work-id="selectedWork.id"
            :active-path="playingPath"
            @play="playFile"
          />
        </div>
        <div v-else class="mt-2 border border-base rounded-2xl border-dashed px-3 py-6 text-center text-xs text-muted">
          {{ selectedWork.path ? '暂无文件树，可尝试重新导入' : '该版本尚未关联本地目录' }}
        </div>

        <p class="mt-2 rounded-lg bg-input/50 px-2.5 py-2 text-[11px] text-muted">
          点击音轨或音频文件即可试听；图片、视频、字幕等其它文件会在新标签页打开。字幕会自动关联同名 .vtt / .srt / .ass / .lrc 文件。
        </p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.asmr-tab-active {
  color: rgb(var(--c-text-on-primary));
  background-image: linear-gradient(135deg, rgba(var(--c-primary), 1), rgba(var(--c-primary-hover), 1));
}
</style>
