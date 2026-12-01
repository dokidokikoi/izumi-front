<script setup lang="ts">
import type { AsmrTrack } from '~/utils/asmr'
import type { SubtitleCue } from '~/utils/subtitles'
import { ArrowLeftBold, ArrowRightBold, Headset, VideoPause, VideoPlay } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { asmrFileUrl } from '~/apis/asmr'
import { formatDuration } from '~/utils/asmr'
import { imageUrl } from '~/utils/image'
import { findActiveCueIndex, parseSubtitles } from '~/utils/subtitles'

const props = defineProps<{
  workId: number
  tracks: AsmrTrack[]
  cover?: string
}>()

const currentPath = defineModel<string | null>('currentPath')

const audioRef = ref<HTMLAudioElement | null>(null)
const transcriptRef = ref<HTMLElement | null>(null)
const isPlaying = ref(false)
const currentTime = ref(0)
const duration = ref(0)
const volume = ref(0.8)
const rate = ref(1)
const cues = ref<SubtitleCue[]>([])
const activeCueIndex = ref(-1)
const subtitleLoading = ref(false)
const subtitleError = ref('')
const subtitleEnabled = ref(true)
const showTranscript = ref(false)

let subtitleToken = 0

const currentTrack = computed(() => props.tracks.find(track => track.path === currentPath.value) ?? null)
const currentIndex = computed(() => currentTrack.value ? props.tracks.indexOf(currentTrack.value) : -1)
const currentSrc = computed(() => (
  currentTrack.value ? asmrFileUrl(props.workId, currentTrack.value.path) : undefined
))
const activeCue = computed(() => (
  activeCueIndex.value >= 0 ? cues.value[activeCueIndex.value] : null
))
const coverUrl = computed(() => imageUrl(props.cover))
const progressPercent = computed(() => (
  duration.value > 0 ? Math.min(100, (currentTime.value / duration.value) * 100) : 0
))
const volumePercent = computed(() => Math.round(volume.value * 100))
const progressStyle = computed(() => ({ '--range-progress': `${progressPercent.value}%` }))
const volumeStyle = computed(() => ({ '--range-progress': `${volumePercent.value}%` }))

function resetForTrack() {
  isPlaying.value = false
  currentTime.value = 0
  duration.value = 0
  cues.value = []
  activeCueIndex.value = -1
  subtitleLoading.value = false
  subtitleError.value = ''
  showTranscript.value = false
  subtitleToken++
}

async function loadSubtitle(track: AsmrTrack | null) {
  const subtitle = track?.subtitle
  if (!subtitle) {
    subtitleEnabled.value = false
    return
  }

  const token = ++subtitleToken
  subtitleEnabled.value = true
  subtitleLoading.value = true
  subtitleError.value = ''

  try {
    const res = await fetch(asmrFileUrl(props.workId, subtitle.path))
    if (!res.ok)
      throw new Error(`HTTP ${res.status}`)
    const text = await res.text()
    if (token !== subtitleToken)
      return
    cues.value = parseSubtitles(text, subtitle.format)
    if (!cues.value.length)
      subtitleError.value = '字幕为空或解析失败'
    else
      updateActiveCue(audioRef.value?.currentTime ?? 0)
  }
  catch {
    if (token === subtitleToken)
      subtitleError.value = '字幕加载失败'
  }
  finally {
    if (token === subtitleToken)
      subtitleLoading.value = false
  }
}

function updateActiveCue(time: number) {
  const index = findActiveCueIndex(cues.value, time)
  if (index === activeCueIndex.value)
    return
  activeCueIndex.value = index
  if (showTranscript.value)
    void scrollActiveCue()
}

async function scrollActiveCue() {
  await nextTick()
  transcriptRef.value
    ?.querySelector('[data-active="true"]')
    ?.scrollIntoView({ block: 'nearest' })
}

function playTrack(track: AsmrTrack) {
  if (currentPath.value === track.path) {
    void togglePlay()
    return
  }
  currentPath.value = track.path
}

async function togglePlay() {
  const audio = audioRef.value
  if (!currentTrack.value) {
    if (props.tracks.length)
      currentPath.value = props.tracks[0].path
    return
  }
  if (!audio)
    return
  if (audio.paused) {
    try {
      await audio.play()
    }
    catch {}
  }
  else {
    audio.pause()
  }
}

function prev() {
  if (currentIndex.value > 0)
    currentPath.value = props.tracks[currentIndex.value - 1].path
}

function next() {
  if (currentIndex.value >= 0 && currentIndex.value < props.tracks.length - 1)
    currentPath.value = props.tracks[currentIndex.value + 1].path
}

function onEnded() {
  if (currentIndex.value >= 0 && currentIndex.value < props.tracks.length - 1)
    currentPath.value = props.tracks[currentIndex.value + 1].path
  else
    isPlaying.value = false
}

function onLoadedMetadata() {
  const audio = audioRef.value
  if (!audio)
    return
  duration.value = Number.isFinite(audio.duration) ? audio.duration : 0
  audio.volume = volume.value
  audio.playbackRate = rate.value
}

function onTimeUpdate() {
  const audio = audioRef.value
  if (!audio)
    return
  currentTime.value = audio.currentTime
  updateActiveCue(audio.currentTime)
}

function seek(event: Event) {
  const audio = audioRef.value
  if (!audio)
    return
  const value = Number((event.target as HTMLInputElement).value)
  audio.currentTime = value
  currentTime.value = value
  updateActiveCue(value)
}

function seekTo(seconds: number) {
  const audio = audioRef.value
  if (!audio)
    return
  audio.currentTime = seconds
  currentTime.value = seconds
  updateActiveCue(seconds)
}

function onError() {
  isPlaying.value = false
  if (currentTrack.value)
    ElMessage.error('音频加载失败，请确认后端流接口可用')
}

watch(currentPath, async (path) => {
  resetForTrack()
  const track = currentTrack.value
  if (!path || !track)
    return

  void loadSubtitle(track)
  await nextTick()

  const audio = audioRef.value
  if (!audio)
    return
  audio.load()
  try {
    await audio.play()
  }
  catch {}
})

watch(volume, (value) => {
  if (audioRef.value)
    audioRef.value.volume = value
})

watch(rate, (value) => {
  if (audioRef.value)
    audioRef.value.playbackRate = value
})

watch(showTranscript, (value) => {
  if (value)
    void scrollActiveCue()
})

watch(() => props.workId, () => {
  currentPath.value = null
  resetForTrack()
})

watch(() => props.tracks, () => {
  if (currentPath.value && !props.tracks.some(track => track.path === currentPath.value))
    currentPath.value = null
})

onBeforeUnmount(() => {
  audioRef.value?.pause()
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

        <!-- 当前字幕 -->
        <div
          v-if="currentTrack?.subtitle"
          class="mt-3 min-h-12 whitespace-pre-wrap border-l-2 border-primary/50 rounded-r-xl bg-primary/5 px-3 py-2.5 text-sm text-main leading-relaxed"
        >
          <span v-if="subtitleLoading" class="text-muted">字幕加载中…</span>
          <span v-else-if="subtitleError" class="text-amber-500">{{ subtitleError }}</span>
          <span v-else-if="subtitleEnabled">{{ activeCue?.text || '…' }}</span>
          <span v-else class="text-muted">字幕已关闭</span>
        </div>
        <div v-else-if="currentTrack" class="mt-3 flex items-center gap-1.5 text-[11px] text-muted">
          <el-icon :size="12">
            <Headset />
          </el-icon>
          该音轨没有字幕
        </div>

        <!-- 字幕列表 -->
        <div
          v-if="showTranscript && cues.length"
          ref="transcriptRef"
          data-test="asmr-transcript"
          class="mt-2 max-h-60 overflow-auto border border-base rounded-xl bg-page/50 p-1.5"
        >
          <button
            v-for="(cue, index) in cues"
            :key="`${index}-${cue.start}`"
            type="button"
            data-test="asmr-cue"
            :data-active="index === activeCueIndex"
            class="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs leading-relaxed transition"
            :class="index === activeCueIndex ? 'bg-primary/10 text-primary font-medium' : 'text-muted hover:bg-hover'"
            @click="seekTo(cue.start)"
          >
            {{ cue.text }}
          </button>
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

    <audio
      ref="audioRef"
      data-test="asmr-audio"
      :src="currentSrc"
      preload="metadata"
      class="hidden"
      @loadedmetadata="onLoadedMetadata"
      @timeupdate="onTimeUpdate"
      @play="isPlaying = true"
      @pause="isPlaying = false"
      @ended="onEnded"
      @error="onError"
    />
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
</style>
