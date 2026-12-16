<script setup lang="ts">
import {
  ArrowDownBold,
  ArrowLeftBold,
  ArrowRightBold,
  ArrowUpBold,
  Close,
  Headset,
  Microphone,
  Mute,
  Reading,
  RefreshLeft,
  RefreshRight,
  Tickets,
  VideoPause,
  VideoPlay,
} from '@element-plus/icons-vue'
import { useStorage } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsmrPlayerStore } from '~/stores/asmrPlayer'
import { formatDuration } from '~/utils/asmr'

const player = useAsmrPlayerStore()
const router = useRouter()

// 默认展开，可收起为右下角迷你栏
const collapsed = useStorage('asmr-player-collapsed', false)
const lastVolume = useStorage('asmr-player-last-volume', 0.8)
// 卡片封面视图 / 字幕列表视图
const showList = ref(false)
const listRef = ref<HTMLElement | null>(null)

const coverUrl = computed(() => player.coverUrl)
const progressPercent = computed(() => (
  player.duration > 0 ? Math.min(100, (player.currentTime / player.duration) * 100) : 0
))
const progressStyle = computed(() => ({ '--range-progress': `${progressPercent.value}%` }))
const volumeStyle = computed(() => ({ '--range-progress': `${Math.round(player.volume * 100)}%` }))
const canPrev = computed(() => player.currentIndex > 0)
const canNext = computed(() => (
  player.currentIndex >= 0 && player.currentIndex < player.tracks.length - 1
))
const hasSubtitle = computed(() => !!player.currentTrack?.subtitle)
// 全局播放时同步显示当前字幕行，关闭字幕或无字幕时回退到作品名
const subtitleLine = computed(() => {
  if (!hasSubtitle.value || !player.subtitleEnabled)
    return ''
  if (player.subtitleLoading)
    return '字幕加载中…'
  if (player.subtitleError)
    return player.subtitleError
  return player.activeCue?.text || '…'
})
const activeCueText = computed(() => player.activeCue?.text || '…')
const activeCueKey = computed(() => `${player.activeCueIndex}-${activeCueText.value}`)
const subtitleStyle = computed(() => (
  player.subtitleError ? 'text-amber-500' : 'text-muted'
))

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
  const container = listRef.value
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
    if (showList.value)
      scrollToActive()
  }, AUTO_FOLLOW_RESUME_MS)
}

function onListScroll() {
  if (programmaticScroll)
    return
  pauseAutoFollow()
}

function toggleList() {
  showList.value = !showList.value
  if (showList.value) {
    clearAutoFollowTimer()
    autoFollow.value = true
    void nextTick(() => scrollToActive('auto'))
  }
}

function seekToCue(start: number) {
  player.seek(start)
  pauseAutoFollow()
  void nextTick(() => scrollToActive('auto'))
}

watch(() => player.activeCueIndex, () => {
  if (showList.value && autoFollow.value)
    void nextTick(() => scrollToActive())
})

watch(() => player.currentPath, () => {
  autoFollow.value = true
  clearAutoFollowTimer()
})

onBeforeUnmount(() => {
  clearAutoFollowTimer()
  if (programmaticTimer)
    clearTimeout(programmaticTimer)
})

function openWork() {
  if (player.asmrId != null)
    router.push({ path: `/asmr/${player.asmrId}` })
}

function seek(event: Event) {
  player.seek(Number((event.target as HTMLInputElement).value))
}

function seekBy(seconds: number) {
  const target = Math.min(player.duration || 0, Math.max(0, player.currentTime + seconds))
  player.seek(target)
}

function toggleMute() {
  if (player.volume > 0) {
    lastVolume.value = player.volume
    player.volume = 0
  }
  else {
    player.volume = lastVolume.value > 0 ? lastVolume.value : 0.8
  }
}
</script>

<template>
  <div
    data-test="asmr-mini-player"
    :data-playing="player.isPlaying"
    :data-expanded="!collapsed"
    :data-collapsed="collapsed"
    class="fixed bottom-4 right-4 z-40 w-[min(320px,calc(100vw-2rem))]"
  >
    <!-- 迷你栏：收起状态 -->
    <div
      v-if="collapsed"
      data-test="asmr-mini-bar"
      class="flex items-center gap-2.5 border border-base rounded-2xl bg-card/95 p-2 shadow-black/15 shadow-xl backdrop-blur"
    >
      <button
        type="button"
        data-test="asmr-mini-open"
        class="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-input shadow-inner"
        :title="player.workTitle ? `打开作品详情：${player.workTitle}` : '打开作品详情'"
        @click="openWork"
      >
        <img v-if="coverUrl" :src="coverUrl" alt="" class="h-full w-full object-cover">
        <span v-else class="h-full w-full flex items-center justify-center text-primary">
          <el-icon :size="18">
            <Headset />
          </el-icon>
        </span>
      </button>
      <button type="button" class="min-w-0 flex-1 text-left" @click="openWork">
        <span class="block truncate text-xs text-main font-semibold">{{ player.currentTrack?.name || 'ASMR' }}</span>
        <span
          v-if="subtitleLine"
          data-test="asmr-mini-subtitle"
          class="block truncate text-[10px]"
          :class="subtitleStyle"
          :title="subtitleLine"
        >
          {{ subtitleLine }}
        </span>
        <span v-else class="block truncate text-[10px] text-muted">{{ player.workTitle || 'Izumi ASMR' }}</span>
      </button>
      <el-button
        type="primary"
        circle
        class="mini-play"
        data-test="asmr-mini-play"
        :icon="player.isPlaying ? VideoPause : VideoPlay"
        aria-label="播放/暂停"
        @click="player.toggle"
      />
      <el-button
        link
        :icon="ArrowUpBold"
        data-test="asmr-mini-expand"
        aria-label="展开播放器"
        title="展开播放器"
        @click="collapsed = false"
      />
      <el-button link :icon="Close" aria-label="关闭播放器" title="关闭播放器" @click="player.stop" />
    </div>

    <!-- 卡片：展开状态 -->
    <div
      v-else
      data-test="asmr-mini-card"
      class="border border-base rounded-2xl bg-card/95 p-3 shadow-black/15 shadow-xl backdrop-blur"
    >
      <!-- 字幕列表视图 -->
      <div v-if="showList" data-test="asmr-mini-transcript-wrap">
        <div class="mb-1.5 flex items-center justify-between gap-2">
          <button type="button" class="min-w-0 flex-1 text-left" @click="openWork">
            <span class="block truncate text-xs text-main font-semibold transition-colors hover:text-primary">
              {{ player.currentTrack?.name || 'ASMR' }}
            </span>
            <span class="block truncate text-[10px] text-muted">{{ player.workTitle || 'Izumi ASMR' }}</span>
          </button>
          <span v-if="!autoFollow" class="shrink-0 text-[10px] text-muted">已暂停跟随</span>
        </div>
        <div
          ref="listRef"
          data-test="asmr-mini-transcript"
          class="relative h-[290px] overflow-y-auto border border-base rounded-xl bg-page/50 p-1.5"
          @scroll.passive="onListScroll"
          @wheel.passive="pauseAutoFollow"
          @touchstart.passive="pauseAutoFollow"
          @touchmove.passive="pauseAutoFollow"
          @pointerdown="pauseAutoFollow"
        >
          <div
            v-if="!player.cues.length"
            class="h-full flex items-center justify-center px-2 text-center text-xs text-muted"
          >
            {{ !hasSubtitle ? '该音轨没有字幕' : (player.subtitleLoading ? '字幕加载中…' : (player.subtitleError || '暂无字幕')) }}
          </div>
          <template v-else>
            <button
              v-for="(cue, index) in player.cues"
              :key="`${index}-${cue.start}`"
              type="button"
              data-test="asmr-mini-cue"
              :data-active="index === player.activeCueIndex"
              class="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs leading-relaxed transition"
              :class="index === player.activeCueIndex
                ? 'bg-primary/10 text-primary font-semibold'
                : 'text-muted hover:bg-hover'"
              @click="seekToCue(cue.start)"
            >
              {{ cue.text }}
            </button>
          </template>
        </div>
      </div>

      <!-- 封面视图 -->
      <template v-else>
        <!-- 封面 -->
        <button
          type="button"
          class="group relative block w-full overflow-hidden rounded-xl bg-input shadow-inner"
          :title="player.workTitle ? `打开作品详情：${player.workTitle}` : '打开作品详情'"
          @click="openWork"
        >
          <img v-if="coverUrl" :src="coverUrl" alt="" class="aspect-[4/3] w-full object-cover transition duration-300 group-hover:scale-[1.02]">
          <span v-else class="aspect-[4/3] w-full flex items-center justify-center text-primary">
            <el-icon :size="34">
              <Headset />
            </el-icon>
          </span>
          <span v-if="player.isPlaying" class="absolute bottom-2 left-2 flex items-end gap-0.5 rounded-md bg-black/35 px-1.5 py-1">
            <span class="eq-bar" style="animation-delay: 0s" />
            <span class="eq-bar" style="animation-delay: 0.18s" />
            <span class="eq-bar" style="animation-delay: 0.36s" />
          </span>
        </button>

        <!-- 曲目信息 -->
        <div class="mt-2 text-center">
          <button
            type="button"
            data-test="asmr-mini-open"
            class="block w-full"
            :title="player.workTitle ? `打开作品详情：${player.workTitle}` : '打开作品详情'"
            @click="openWork"
          >
            <span class="line-clamp-1 text-sm text-main font-semibold leading-snug transition-colors hover:text-primary">
              {{ player.currentTrack?.name || 'ASMR' }}
            </span>
          </button>
          <p class="mt-0.5 truncate text-[11px] text-muted">
            {{ player.workTitle || 'Izumi ASMR' }}
          </p>
        </div>

        <!-- 当前字幕（歌词式突出显示） -->
        <div
          v-if="hasSubtitle"
          class="mt-2 min-h-[52px] flex items-center justify-center px-1 text-center"
        >
          <p v-if="!player.subtitleEnabled" class="text-xs text-muted">
            字幕已关闭
          </p>
          <p v-else-if="player.subtitleLoading" class="text-xs text-muted">
            字幕加载中…
          </p>
          <p v-else-if="player.subtitleError" class="text-xs text-amber-500">
            {{ player.subtitleError }}
          </p>
          <Transition v-else name="cue-fade" mode="out-in">
            <p
              :key="activeCueKey"
              data-test="asmr-mini-subtitle"
              class="line-clamp-3 text-[15px] text-primary font-semibold leading-snug"
              :title="activeCueText"
            >
              {{ activeCueText }}
            </p>
          </Transition>
        </div>
      </template>

      <!-- 进度 -->
      <div class="mt-2">
        <input
          type="range"
          class="mini-range w-full"
          min="0"
          :max="player.duration || 0"
          step="0.1"
          :value="player.currentTime"
          :disabled="!player.duration"
          :style="progressStyle"
          aria-label="播放进度"
          @input="seek"
        >
        <div class="mt-1 flex items-center justify-between text-[11px] text-muted font-mono">
          <span>{{ formatDuration(player.currentTime) || '0:00' }}</span>
          <span>{{ formatDuration(player.duration) || '0:00' }}</span>
        </div>
      </div>

      <!-- 播放控制 -->
      <div class="mt-1.5 flex items-center justify-center gap-3">
        <el-button
          link
          :icon="ArrowLeftBold"
          :disabled="!canPrev"
          aria-label="上一首"
          title="上一首"
          @click="player.prev"
        />
        <el-button
          link
          :icon="RefreshLeft"
          :disabled="!player.duration"
          aria-label="后退 15 秒"
          title="后退 15 秒"
          @click="seekBy(-15)"
        />
        <el-button
          type="primary"
          circle
          class="mini-play mini-play-lg"
          data-test="asmr-mini-play"
          :icon="player.isPlaying ? VideoPause : VideoPlay"
          aria-label="播放/暂停"
          @click="player.toggle"
        />
        <el-button
          link
          :icon="RefreshRight"
          :disabled="!player.duration"
          aria-label="快进 15 秒"
          title="快进 15 秒"
          @click="seekBy(15)"
        />
        <el-button
          link
          :icon="ArrowRightBold"
          :disabled="!canNext"
          aria-label="下一首"
          title="下一首"
          @click="player.next"
        />
      </div>

      <!-- 音量 -->
      <div class="mt-1.5 flex items-center gap-2">
        <el-button
          link
          size="small"
          :icon="player.volume > 0 ? Microphone : Mute"
          :aria-label="player.volume > 0 ? '静音' : '取消静音'"
          :title="player.volume > 0 ? '静音' : '取消静音'"
          @click="toggleMute"
        />
        <input
          v-model.number="player.volume"
          type="range"
          min="0"
          max="1"
          step="0.05"
          class="mini-range flex-1"
          :style="volumeStyle"
          aria-label="音量"
        >
      </div>

      <!-- 底部小工具栏 -->
      <div class="mt-2 flex items-center justify-center gap-4 border-t border-base pt-1.5">
        <el-button
          v-if="hasSubtitle"
          link
          size="small"
          :icon="Reading"
          data-test="asmr-mini-subtitle-list"
          :class="showList ? 'text-primary' : 'text-muted'"
          :title="showList ? '返回封面' : '字幕列表'"
          :aria-label="showList ? '返回封面' : '字幕列表'"
          :aria-pressed="showList"
          @click="toggleList"
        />
        <el-button
          v-if="hasSubtitle"
          link
          size="small"
          :icon="Tickets"
          data-test="asmr-mini-subtitle-toggle"
          :class="player.subtitleEnabled ? 'text-primary' : 'text-muted'"
          :title="player.subtitleEnabled ? '关闭字幕' : '开启字幕'"
          :aria-label="player.subtitleEnabled ? '关闭字幕' : '开启字幕'"
          @click="player.subtitleEnabled = !player.subtitleEnabled"
        />
        <el-button
          link
          size="small"
          :icon="ArrowDownBold"
          data-test="asmr-mini-expand"
          aria-label="收起为迷你栏"
          title="收起为迷你栏"
          @click="collapsed = true"
        />
        <el-button
          link
          size="small"
          :icon="Close"
          aria-label="关闭播放器"
          title="关闭播放器"
          @click="player.stop"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.mini-play {
  width: 28px;
  height: 28px;
  border: none !important;
  color: rgb(var(--c-text-on-primary)) !important;
  background-image: linear-gradient(135deg, rgba(var(--c-primary), 1), rgba(var(--c-primary-hover), 1)) !important;
  box-shadow: 0 6px 14px -8px rgba(var(--c-primary), 0.8);
}

.mini-play-lg {
  width: 42px;
  height: 42px;
}

.mini-range {
  appearance: none;
  height: 4px;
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

.mini-range:disabled {
  cursor: default;
  opacity: 0.5;
}

.mini-range::-webkit-slider-thumb {
  appearance: none;
  width: 12px;
  height: 12px;
  border: 2px solid rgb(var(--c-primary));
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 4px rgb(0 0 0 / 20%);
}

.mini-range::-moz-range-thumb {
  width: 10px;
  height: 10px;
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
