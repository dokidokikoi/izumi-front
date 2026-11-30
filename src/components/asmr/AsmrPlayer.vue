<script setup lang="ts">
import type { AsmrTrack } from '~/utils/asmr'
import type { SubtitleCue } from '~/utils/subtitles'
import { ArrowLeftBold, ArrowRightBold, VideoPause, VideoPlay } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { asmrFileUrl } from '~/apis/asmr'
import { formatDuration } from '~/utils/asmr'
import { findActiveCueIndex, parseSubtitles } from '~/utils/subtitles'

const props = defineProps<{
  workId: number
  tracks: AsmrTrack[]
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
    <div class="border border-base rounded-xl bg-page p-3">
      <div class="flex items-center gap-2">
        <el-button
          type="primary"
          circle
          data-test="asmr-play"
          :icon="isPlaying ? VideoPause : VideoPlay"
          :disabled="!tracks.length"
          @click="togglePlay"
        />
        <div class="min-w-0 flex-1">
          <div class="truncate text-sm text-main font-medium">
            {{ currentTrack?.name || '选择音轨开始播放' }}
          </div>
          <div class="truncate text-[11px] text-faint">
            {{ currentTrack ? currentTrack.path : '点击下方音轨或文件树中的音频文件' }}
          </div>
        </div>
        <el-select v-model.number="rate" size="small" class="w-20">
          <el-option :value="0.75" label="0.75x" />
          <el-option :value="1" label="1x" />
          <el-option :value="1.25" label="1.25x" />
          <el-option :value="1.5" label="1.5x" />
          <el-option :value="2" label="2x" />
        </el-select>
      </div>

      <div class="mt-2 flex items-center gap-2 text-[11px] text-muted">
        <span class="w-10 shrink-0 text-right font-mono">{{ formatDuration(currentTime) || '0:00' }}</span>
        <input
          type="range"
          class="flex-1 accent-primary"
          min="0"
          :max="duration || 0"
          step="0.1"
          :value="currentTime"
          :disabled="!currentTrack"
          @input="seek"
        >
        <span class="w-10 shrink-0 font-mono">{{ formatDuration(duration) || '0:00' }}</span>
      </div>

      <div class="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-muted">
        <el-button link size="small" :icon="ArrowLeftBold" :disabled="currentIndex <= 0" @click="prev">
          上一首
        </el-button>
        <el-button link size="small" :icon="ArrowRightBold" :disabled="currentIndex < 0 || currentIndex >= tracks.length - 1" @click="next">
          下一首
        </el-button>

        <label class="flex items-center gap-1">
          音量
          <input v-model.number="volume" type="range" min="0" max="1" step="0.05" class="w-24 accent-primary sm:w-20">
        </label>

        <el-switch
          v-model="subtitleEnabled"
          size="small"
          active-text="字幕"
          :disabled="!currentTrack?.subtitle || !cues.length"
        />
        <el-button v-if="cues.length" link size="small" data-test="asmr-subtitle-list" @click="showTranscript = !showTranscript">
          {{ showTranscript ? '收起字幕列表' : '字幕列表' }}
        </el-button>
      </div>

      <!-- 当前字幕 -->
      <div
        v-if="currentTrack?.subtitle"
        class="mt-2 min-h-10 whitespace-pre-wrap rounded bg-input px-3 py-2 text-sm text-main"
      >
        <span v-if="subtitleLoading" class="text-muted">字幕加载中…</span>
        <span v-else-if="subtitleError" class="text-amber-500">{{ subtitleError }}</span>
        <span v-else-if="subtitleEnabled">{{ activeCue?.text || '…' }}</span>
        <span v-else class="text-muted">字幕已关闭</span>
      </div>
      <div v-else-if="currentTrack" class="mt-2 text-[11px] text-faint">
        该音轨没有字幕
      </div>

      <!-- 字幕列表 -->
      <div
        v-if="showTranscript && cues.length"
        ref="transcriptRef"
        data-test="asmr-transcript"
        class="mt-2 max-h-60 overflow-auto border border-base rounded p-1"
      >
        <button
          v-for="(cue, index) in cues"
          :key="`${index}-${cue.start}`"
          type="button"
          data-test="asmr-cue"
          :data-active="index === activeCueIndex"
          class="block w-full rounded px-2 py-1 text-left text-xs leading-relaxed"
          :class="index === activeCueIndex ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-hover'"
          @click="seekTo(cue.start)"
        >
          {{ cue.text }}
        </button>
      </div>
    </div>

    <!-- 音轨列表 -->
    <div v-if="tracks.length" class="overflow-hidden border border-base rounded-xl">
      <div class="flex items-center justify-between border-b border-base bg-page/50 px-3 py-2 text-xs text-muted">
        <span>音轨</span>
        <span>{{ tracks.length }} 首</span>
      </div>
      <div class="max-h-72 overflow-auto p-1">
        <button
          v-for="track in tracks"
          :key="track.path"
          type="button"
          data-test="asmr-track"
          class="w-full flex items-center gap-2 rounded px-2 py-1.5 text-left text-sm transition"
          :class="track.path === currentPath ? 'bg-primary/10 text-primary' : 'text-main hover:bg-hover'"
          @click="playTrack(track)"
        >
          <el-icon class="shrink-0">
            <VideoPause v-if="track.path === currentPath && isPlaying" />
            <VideoPlay v-else />
          </el-icon>
          <span class="flex-1 truncate">{{ track.name }}</span>
          <span
            v-if="track.subtitle"
            class="shrink-0 rounded bg-success/10 px-1.5 py-0.5 text-[10px] text-success"
          >
            字幕
          </span>
        </button>
      </div>
    </div>

    <div v-else class="border border-base rounded-xl px-3 py-4 text-center text-xs text-faint">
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
