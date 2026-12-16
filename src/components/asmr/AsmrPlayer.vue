<script setup lang="ts">
import type { AsmrTrack } from '~/utils/asmr'
import { ArrowLeftBold, ArrowRightBold, Headset, VideoPause, VideoPlay } from '@element-plus/icons-vue'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useAsmrPlayerStore } from '~/stores/asmrPlayer'
import { formatDuration } from '~/utils/asmr'
import { imageUrl } from '~/utils/image'

const props = defineProps<{
  asmrId: number
  workId: number
  title?: string
  tracks: AsmrTrack[]
  cover?: string
}>()

// 播放状态由全局播放器持有，路由切换后继续播放
const player = useAsmrPlayerStore()

const transcriptRef = ref<HTMLElement | null>(null)
const showTranscript = ref(false)

const isActiveWork = computed(() => player.workId === props.workId)
const currentTrack = computed(() => isActiveWork.value ? player.currentTrack : null)
const currentPath = computed(() => isActiveWork.value ? player.currentPath : null)
const currentIndex = computed(() => {
  if (!currentTrack.value)
    return -1
  return props.tracks.findIndex(track => track.path === currentTrack.value!.path)
})
const isPlaying = computed(() => isActiveWork.value && player.isPlaying)
const currentTime = computed(() => isActiveWork.value ? player.currentTime : 0)
const duration = computed(() => isActiveWork.value ? player.duration : 0)
const cues = computed(() => isActiveWork.value ? player.cues : [])
const activeCueIndex = computed(() => isActiveWork.value ? player.activeCueIndex : -1)
const activeCue = computed(() => (
  activeCueIndex.value >= 0 ? cues.value[activeCueIndex.value] ?? null : null
))
const subtitleLoading = computed(() => isActiveWork.value && player.subtitleLoading)
const subtitleError = computed(() => isActiveWork.value ? player.subtitleError : '')
const coverUrl = computed(() => imageUrl(props.cover))
const progressPercent = computed(() => (
  duration.value > 0 ? Math.min(100, (currentTime.value / duration.value) * 100) : 0
))
const volumePercent = computed(() => Math.round(player.volume * 100))
const progressStyle = computed(() => ({ '--range-progress': `${progressPercent.value}%` }))
const volumeStyle = computed(() => ({ '--range-progress': `${volumePercent.value}%` }))

const volume = computed({
  get: () => player.volume,
  set: (value: number) => { player.volume = value },
})

const rate = computed({
  get: () => player.rate,
  set: (value: number) => { player.rate = value },
})

const subtitleEnabled = computed({
  get: () => player.subtitleEnabled,
  set: (value: boolean) => { player.subtitleEnabled = value },
})

const previousCueText = computed(() => {
  if (!subtitleEnabled.value || activeCueIndex.value <= 0)
    return ''
  return cues.value[activeCueIndex.value - 1]?.text ?? ''
})
const nextCueText = computed(() => {
  if (!subtitleEnabled.value || activeCueIndex.value < 0)
    return ''
  return cues.value[activeCueIndex.value + 1]?.text ?? ''
})
const activeCueKey = computed(() => `${activeCueIndex.value}-${activeCue.value?.text ?? ''}`)

// 用户手动滚动字幕后暂停自动跟随，长时间无操作后再恢复并跳回当前字幕
const AUTO_FOLLOW_RESUME_MS = 5000
const autoFollow = ref(true)
let autoFollowTimer: ReturnType<typeof setTimeout> | null = null
let programmaticTimer: ReturnType<typeof setTimeout> | null = null
let programmaticScroll = false

function clearAutoFollowTimer() {
  if (autoFollowTimer) {
    clearTimeout(autoFollowTimer)
    autoFollowTimer = null
  }
}

function scrollToActive(behavior: ScrollBehavior = 'smooth') {
  const container = transcriptRef.value
  const active = container?.querySelector<HTMLElement>('[data-active="true"]')
  if (!container || !active)
    return

  programmaticScroll = true
  const top = active.offsetTop - (container.clientHeight - active.clientHeight) / 2
  container.scrollTo({ top: Math.max(0, top), behavior })
  if (programmaticTimer)
    clearTimeout(programmaticTimer)
  programmaticTimer = setTimeout(() => {
    programmaticScroll = false
    programmaticTimer = null
  }, 600)
}

function pauseAutoFollow() {
  autoFollow.value = false
  clearAutoFollowTimer()
  autoFollowTimer = setTimeout(() => {
    autoFollowTimer = null
    autoFollow.value = true
    if (showTranscript.value)
      scrollToActive()
  }, AUTO_FOLLOW_RESUME_MS)
}

function onTranscriptScroll() {
  if (programmaticScroll)
    return
  pauseAutoFollow()
}

function playTrack(track: AsmrTrack) {
  player.playTrack({
    asmrId: props.asmrId,
    workId: props.workId,
    title: props.title,
    cover: props.cover,
    tracks: props.tracks,
    path: track.path,
  })
}

function togglePlay() {
  if (isActiveWork.value && player.currentPath) {
    void player.toggle()
    return
  }
  if (props.tracks.length)
    playTrack(props.tracks[0]!)
}

function prev() {
  if (isActiveWork.value)
    player.prev()
}

function next() {
  if (isActiveWork.value)
    player.next()
}

function seek(event: Event) {
  if (!isActiveWork.value)
    return
  player.seek(Number((event.target as HTMLInputElement).value))
}

function seekTo(seconds: number) {
  if (!isActiveWork.value)
    return
  player.seek(seconds)
  pauseAutoFollow()
  void nextTick(() => scrollToActive('auto'))
}

watch(activeCueIndex, () => {
  if (showTranscript.value && autoFollow.value)
    void nextTick(() => scrollToActive())
})

watch(showTranscript, (value) => {
  if (!value)
    return
  clearAutoFollowTimer()
  autoFollow.value = true
  void nextTick(() => scrollToActive('auto'))
})

watch(() => props.workId, () => {
  showTranscript.value = false
})

watch(currentPath, () => {
  autoFollow.value = true
  clearAutoFollowTimer()
})

onBeforeUnmount(() => {
  clearAutoFollowTimer()
  if (programmaticTimer)
    clearTimeout(programmaticTimer)
})
</script>

<template>
  <div class="text-left space-y-3">
    <!-- 播放器 -->
    <div class="relative overflow-hidden border border-base rounded-2xl bg-card p-4 shadow-sm">
      <div class="pointer-events-none absolute h-48 w-48 rounded-full bg-primary/10 blur-3xl -right-20 -top-20" />

      <div class="relative">
        <div class="flex items-center gap-3">
          <!-- 封面 / 正在播放指示 -->
          <div class="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-input shadow-inner">
            <img v-if="coverUrl" :src="coverUrl" alt="" class="h-full w-full object-cover">
            <div v-else class="h-full w-full flex items-center justify-center text-primary">
              <el-icon :size="22">
                <Headset />
              </el-icon>
            </div>
            <div v-if="isPlaying" class="absolute inset-0 flex items-end justify-center gap-0.5 bg-black/30 pb-1.5">
              <span class="eq-bar" style="animation-delay: 0s" />
              <span class="eq-bar" style="animation-delay: 0.18s" />
              <span class="eq-bar" style="animation-delay: 0.36s" />
            </div>
          </div>

          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span v-if="isPlaying" class="shrink-0 rounded-full bg-success/10 px-1.5 py-0.5 text-[10px] text-success font-semibold">
                播放中
              </span>
              <div class="truncate text-sm text-main font-semibold">
                {{ currentTrack?.name || '选择音轨开始播放' }}
              </div>
            </div>
            <div class="mt-0.5 truncate text-[11px] text-muted">
              {{ currentTrack ? currentTrack.path : '点击下方音轨或文件树中的音频文件' }}
            </div>
          </div>

          <el-select v-model.number="rate" size="small" class="w-20 shrink-0">
            <el-option :value="0.75" label="0.75x" />
            <el-option :value="1" label="1x" />
            <el-option :value="1.25" label="1.25x" />
            <el-option :value="1.5" label="1.5x" />
            <el-option :value="2" label="2x" />
          </el-select>
        </div>

        <!-- 进度 -->
        <div class="mt-3 flex items-center gap-2 text-[11px] text-muted">
          <span class="w-10 shrink-0 text-right font-mono">{{ formatDuration(currentTime) || '0:00' }}</span>
          <input
            type="range"
            class="asmr-range flex-1"
            min="0"
            :max="duration || 0"
            step="0.1"
            :value="currentTime"
            :disabled="!currentTrack"
            :style="progressStyle"
            @input="seek"
          >
          <span class="w-10 shrink-0 font-mono">{{ formatDuration(duration) || '0:00' }}</span>
        </div>

        <!-- 控制 -->
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <div class="flex items-center gap-1 rounded-full bg-page/70 p-1">
            <el-button link :icon="ArrowLeftBold" :disabled="currentIndex <= 0" aria-label="上一首" @click="prev" />
            <el-button
              type="primary"
              circle
              class="player-play"
              data-test="asmr-play"
              :icon="isPlaying ? VideoPause : VideoPlay"
              :disabled="!tracks.length"
              @click="togglePlay"
            />
            <el-button link :icon="ArrowRightBold" :disabled="currentIndex < 0 || currentIndex >= tracks.length - 1" aria-label="下一首" @click="next" />
          </div>

          <label class="flex items-center gap-2 text-[11px] text-muted">
            <span>音量</span>
            <input
              v-model.number="volume"
              type="range"
              min="0"
              max="1"
              step="0.05"
              class="asmr-range w-24 sm:w-28"
              :style="volumeStyle"
            >
          </label>

          <div class="ml-auto flex items-center gap-2">
            <el-switch
              v-model="subtitleEnabled"
              size="small"
              active-text="字幕"
              :disabled="!currentTrack?.subtitle || !cues.length"
            />
            <el-button v-if="cues.length" link size="small" data-test="asmr-subtitle-list" @click="showTranscript = !showTranscript">
              {{ showTranscript ? '收起字幕' : '字幕列表' }}
            </el-button>
          </div>
        </div>

        <!-- 当前字幕（歌词式突出显示） -->
        <div
          v-if="currentTrack?.subtitle"
          class="mt-4 min-h-[120px] flex flex-col items-center justify-center border border-base rounded-2xl bg-page/40 px-4 py-4 text-center"
        >
          <span v-if="subtitleLoading" class="text-sm text-muted">字幕加载中…</span>
          <span v-else-if="subtitleError" class="text-sm text-amber-500">{{ subtitleError }}</span>
          <span v-else-if="!subtitleEnabled" class="text-sm text-muted">字幕已关闭</span>
          <Transition v-else name="cue-fade" mode="out-in">
            <div :key="activeCueKey" class="w-full">
              <p class="h-5 truncate text-xs text-muted">
                {{ previousCueText }}
              </p>
              <p
                data-test="asmr-current-subtitle"
                class="my-1.5 min-h-[2.75rem] flex items-center justify-center whitespace-pre-wrap text-lg text-primary font-bold leading-snug sm:text-xl"
              >
                {{ activeCue?.text || '…' }}
              </p>
              <p class="h-5 truncate text-xs text-muted">
                {{ nextCueText }}
              </p>
            </div>
          </Transition>
        </div>
        <div v-else-if="currentTrack" class="mt-3 flex items-center gap-1.5 text-[11px] text-muted">
          <el-icon :size="12">
            <Headset />
          </el-icon>
          该音轨没有字幕
        </div>

        <!-- 字幕列表 -->
        <div v-if="showTranscript && cues.length" class="mt-2">
          <div class="mb-1 flex items-center justify-between px-1 text-[11px] text-muted">
            <span>字幕列表 · 点击跳转</span>
            <span v-if="!autoFollow">已暂停跟随</span>
          </div>
          <div
            ref="transcriptRef"
            data-test="asmr-transcript"
            class="relative max-h-60 overflow-auto border border-base rounded-xl bg-page/50 p-1.5"
            @scroll.passive="onTranscriptScroll"
            @wheel.passive="pauseAutoFollow"
            @touchstart.passive="pauseAutoFollow"
            @touchmove.passive="pauseAutoFollow"
            @pointerdown="pauseAutoFollow"
          >
            <button
              v-for="(cue, index) in cues"
              :key="`${index}-${cue.start}`"
              type="button"
              data-test="asmr-cue"
              :data-active="index === activeCueIndex"
              class="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs leading-relaxed transition"
              :class="index === activeCueIndex ? 'bg-primary/10 text-primary font-semibold' : 'text-muted hover:bg-hover'"
              @click="seekTo(cue.start)"
            >
              {{ cue.text }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 音轨列表 -->
    <div v-if="tracks.length" class="overflow-hidden border border-base rounded-2xl bg-card">
      <div class="flex items-center gap-2 border-b border-base bg-page/40 px-4 py-2.5">
        <div class="h-6 w-6 flex items-center justify-center rounded-lg bg-primary/10 text-primary">
          <el-icon :size="14">
            <Headset />
          </el-icon>
        </div>
        <span class="text-xs text-main font-semibold">音轨</span>
        <span class="rounded-full bg-input px-2 py-0.5 text-[10px] text-muted font-medium">{{ tracks.length }}</span>
      </div>
      <div class="max-h-72 overflow-auto p-1.5">
        <button
          v-for="track in tracks"
          :key="track.path"
          type="button"
          data-test="asmr-track"
          class="group w-full flex items-center gap-2.5 rounded-xl px-2 py-2 text-left transition"
          :class="track.path === currentPath ? 'bg-primary/8 ring-1 ring-primary/15' : 'hover:bg-page'"
          @click="playTrack(track)"
        >
          <span
            class="h-8 w-8 flex shrink-0 items-center justify-center rounded-lg transition"
            :class="track.path === currentPath ? 'bg-primary text-text shadow-md shadow-primary/25' : 'bg-input text-muted group-hover:text-primary'"
          >
            <span v-if="track.path === currentPath && isPlaying" class="h-3.5 flex items-end gap-0.5">
              <span class="eq-mini" style="animation-delay: 0s" />
              <span class="eq-mini" style="animation-delay: 0.18s" />
              <span class="eq-mini" style="animation-delay: 0.36s" />
            </span>
            <el-icon v-else :size="14">
              <VideoPlay />
            </el-icon>
          </span>
          <span
            class="min-w-0 flex-1 truncate text-sm"
            :class="track.path === currentPath ? 'text-primary font-medium' : 'text-main'"
          >
            {{ track.name }}
          </span>
          <span
            v-if="track.subtitle"
            class="shrink-0 rounded-md bg-success/10 px-1.5 py-0.5 text-[10px] text-success font-medium"
          >
            字幕
          </span>
        </button>
      </div>
    </div>

    <div v-else class="flex flex-col items-center gap-2 border border-base rounded-2xl bg-card px-4 py-6 text-center text-xs text-muted">
      <div class="h-10 w-10 flex items-center justify-center rounded-xl bg-input">
        <el-icon :size="18">
          <Headset />
        </el-icon>
      </div>
      该版本没有可播放的音频文件
    </div>
  </div>
</template>

<style scoped>
.player-play {
  width: 44px;
  height: 44px;
  border: none !important;
  color: rgb(var(--c-text-on-primary)) !important;
  background-image: linear-gradient(135deg, rgba(var(--c-primary), 1), rgba(var(--c-primary-hover), 1)) !important;
  box-shadow: 0 10px 20px -10px rgba(var(--c-primary), 0.7);
}

.asmr-range {
  appearance: none;
  height: 6px;
  border-radius: 999px;
  outline: none;
  cursor: pointer;
  background: linear-gradient(
    to right,
    rgb(var(--c-primary)) 0%,
    rgb(var(--c-primary)) var(--range-progress),
    rgba(var(--c-bg-input), 1) var(--range-progress),
    rgba(var(--c-bg-input), 1) 100%
  );
}

.asmr-range:disabled {
  cursor: default;
  opacity: 0.5;
}

.asmr-range::-webkit-slider-thumb {
  appearance: none;
  width: 14px;
  height: 14px;
  border: 2px solid rgb(var(--c-primary));
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 4px rgb(0 0 0 / 20%);
}

.asmr-range::-moz-range-thumb {
  width: 12px;
  height: 12px;
  border: 2px solid rgb(var(--c-primary));
  border-radius: 50%;
  background: #fff;
}

.eq-bar {
  width: 2px;
  height: 10px;
  border-radius: 2px;
  background: #fff;
  animation: eq-bounce 0.7s ease-in-out infinite alternate;
}

.eq-mini {
  width: 2px;
  height: 8px;
  border-radius: 2px;
  background: currentColor;
  animation: eq-bounce 0.7s ease-in-out infinite alternate;
}

@keyframes eq-bounce {
  from {
    transform: scaleY(0.35);
  }

  to {
    transform: scaleY(1);
  }
}

.cue-fade-enter-active,
.cue-fade-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}

.cue-fade-enter-from {
  opacity: 0;
  transform: translateY(4px);
}

.cue-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
</style>
