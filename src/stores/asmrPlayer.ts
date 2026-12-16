import type { AsmrTrack } from '~/utils/asmr'
import type { SubtitleCue } from '~/utils/subtitles'
import { useStorage } from '@vueuse/core'
import { ElMessage } from 'element-plus'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { asmrFileUrl } from '~/apis/asmr'
import { imageUrl } from '~/utils/image'
import { findActiveCueIndex, parseSubtitles } from '~/utils/subtitles'

export interface AsmrPlayTrackPayload {
  // ASMR 作品 ID（跳转详情页用）
  asmrId: number
  // 语言版本 ID（文件流接口用）
  workId: number
  title?: string
  cover?: string
  tracks: AsmrTrack[]
  path: string
}

// 全局播放器：audio 元素独立于组件生命周期，路由切换时继续播放
export const useAsmrPlayerStore = defineStore('asmrPlayer', () => {
  let audio: HTMLAudioElement | null = null
  let subtitleToken = 0

  // 音量 / 倍速跨会话保留
  const volume = useStorage('asmr-player-volume', 0.8)
  const rate = useStorage('asmr-player-rate', 1)

  const asmrId = ref<number | null>(null)
  const workId = ref<number | null>(null)
  const workTitle = ref('')
  const cover = ref<string | undefined>()
  const tracks = ref<AsmrTrack[]>([])
  const currentPath = ref<string | null>(null)
  const isPlaying = ref(false)
  const currentTime = ref(0)
  const duration = ref(0)
  const cues = ref<SubtitleCue[]>([])
  const activeCueIndex = ref(-1)
  const subtitleEnabled = ref(true)
  const subtitleLoading = ref(false)
  const subtitleError = ref('')

  const currentTrack = computed(() => tracks.value.find(track => track.path === currentPath.value) ?? null)
  const currentIndex = computed(() => currentTrack.value ? tracks.value.indexOf(currentTrack.value) : -1)
  const hasSession = computed(() => workId.value != null && currentPath.value != null)
  const activeCue = computed(() => activeCueIndex.value >= 0 ? cues.value[activeCueIndex.value] ?? null : null)
  const coverUrl = computed(() => imageUrl(cover.value))

  function clampVolume(value: number) {
    return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0.8))
  }

  function getMediaSession(): MediaSession | null {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator))
      return null
    return navigator.mediaSession
  }

  function updateMediaSession() {
    const session = getMediaSession()
    if (!session)
      return
    const track = currentTrack.value
    if (!track || typeof MediaMetadata === 'undefined') {
      session.metadata = null
      return
    }
    const artwork = coverUrl.value
    session.metadata = new MediaMetadata({
      title: track.name,
      artist: workTitle.value || 'Izumi ASMR',
      album: workTitle.value || 'ASMR',
      artwork: artwork ? [{ src: artwork, sizes: '512x512' }] : [],
    })
  }

  function syncMediaSessionState() {
    const session = getMediaSession()
    if (!session)
      return
    session.playbackState = isPlaying.value
      ? 'playing'
      : (currentPath.value ? 'paused' : 'none')
  }

  function setupMediaSession() {
    const session = getMediaSession()
    if (!session)
      return
    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ['play', () => void toggle()],
      ['pause', () => audio?.pause()],
      ['previoustrack', () => prev()],
      ['nexttrack', () => next()],
      ['seekto', details => seek(details.seekTime ?? 0)],
    ]
    for (const [action, handler] of handlers) {
      try {
        session.setActionHandler(action, handler)
      }
      catch {}
    }
  }

  function ensureAudio() {
    if (typeof Audio === 'undefined')
      return null
    if (audio)
      return audio

    const element = new Audio()
    element.preload = 'metadata'
    element.volume = clampVolume(volume.value)
    element.playbackRate = Number(rate.value) || 1

    element.addEventListener('loadedmetadata', () => {
      duration.value = Number.isFinite(element.duration) ? element.duration : 0
      element.volume = clampVolume(volume.value)
      element.playbackRate = Number(rate.value) || 1
      updateMediaSession()
    })
    element.addEventListener('timeupdate', () => {
      currentTime.value = element.currentTime
      updateActiveCue(element.currentTime)
    })
    element.addEventListener('play', () => {
      isPlaying.value = true
      syncMediaSessionState()
    })
    element.addEventListener('pause', () => {
      isPlaying.value = false
      syncMediaSessionState()
    })
    element.addEventListener('ended', () => {
      if (currentIndex.value >= 0 && currentIndex.value < tracks.value.length - 1) {
        loadTrack(tracks.value[currentIndex.value + 1]!.path)
      }
      else {
        isPlaying.value = false
        syncMediaSessionState()
      }
    })
    element.addEventListener('error', () => {
      isPlaying.value = false
      if (currentPath.value)
        ElMessage.error('音频加载失败，请确认后端流接口可用')
    })

    audio = element
    setupMediaSession()
    return element
  }

  function updateActiveCue(time: number) {
    const index = findActiveCueIndex(cues.value, time)
    if (index !== activeCueIndex.value)
      activeCueIndex.value = index
  }

  async function loadSubtitle(track: AsmrTrack | null) {
    const subtitle = track?.subtitle
    const id = workId.value
    if (!subtitle || id == null) {
      subtitleEnabled.value = false
      return
    }

    const token = ++subtitleToken
    subtitleEnabled.value = true
    subtitleLoading.value = true
    subtitleError.value = ''

    try {
      const res = await fetch(asmrFileUrl(id, subtitle.path))
      if (!res.ok)
        throw new Error(`HTTP ${res.status}`)
      const text = await res.text()
      if (token !== subtitleToken)
        return
      cues.value = parseSubtitles(text, subtitle.format)
      if (!cues.value.length)
        subtitleError.value = '字幕为空或解析失败'
      else
        updateActiveCue(audio?.currentTime ?? 0)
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

  async function playAudio() {
    const element = ensureAudio()
    if (!element)
      return
    try {
      await element.play()
    }
    catch {}
  }

  function loadTrack(path: string) {
    const element = ensureAudio()
    const track = tracks.value.find(item => item.path === path)
    if (!element || !track || workId.value == null)
      return

    currentPath.value = path
    currentTime.value = 0
    duration.value = 0
    cues.value = []
    activeCueIndex.value = -1
    subtitleLoading.value = false
    subtitleError.value = ''
    subtitleEnabled.value = true
    subtitleToken++

    element.src = asmrFileUrl(workId.value, track.path)
    element.load()
    updateMediaSession()
    syncMediaSessionState()
    void playAudio()
    void loadSubtitle(track)
  }

  // 选中音轨：同一首切换播放/暂停，否则切换会话（可能来自另一个作品）
  function playTrack(payload: AsmrPlayTrackPayload) {
    if (!payload.tracks.some(track => track.path === payload.path))
      return

    ensureAudio()
    const sameSession = workId.value === payload.workId && currentPath.value === payload.path
    if (sameSession) {
      void toggle()
      return
    }

    asmrId.value = payload.asmrId
    workId.value = payload.workId
    workTitle.value = payload.title ?? ''
    cover.value = payload.cover
    tracks.value = payload.tracks
    loadTrack(payload.path)
  }

  async function toggle() {
    const element = ensureAudio()
    if (!element || !currentPath.value)
      return
    if (element.paused) {
      try {
        await element.play()
      }
      catch {}
    }
    else {
      element.pause()
    }
  }

  function prev() {
    if (currentIndex.value > 0)
      loadTrack(tracks.value[currentIndex.value - 1]!.path)
  }

  function next() {
    if (currentIndex.value >= 0 && currentIndex.value < tracks.value.length - 1)
      loadTrack(tracks.value[currentIndex.value + 1]!.path)
  }

  function seek(seconds: number) {
    const element = ensureAudio()
    if (!element || !Number.isFinite(seconds))
      return
    element.currentTime = seconds
    currentTime.value = seconds
    updateActiveCue(seconds)
  }

  function stop() {
    subtitleToken++
    const element = audio

    asmrId.value = null
    workId.value = null
    workTitle.value = ''
    cover.value = undefined
    tracks.value = []
    currentPath.value = null
    isPlaying.value = false
    currentTime.value = 0
    duration.value = 0
    cues.value = []
    activeCueIndex.value = -1
    subtitleLoading.value = false
    subtitleError.value = ''
    subtitleEnabled.value = true

    if (element) {
      element.pause()
      element.removeAttribute('src')
      element.load()
    }

    updateMediaSession()
    syncMediaSessionState()
  }

  watch(volume, (value) => {
    if (audio)
      audio.volume = clampVolume(value)
  })

  watch(rate, (value) => {
    if (audio)
      audio.playbackRate = Number(value) || 1
  })

  return {
    asmrId,
    workId,
    workTitle,
    cover,
    tracks,
    currentPath,
    isPlaying,
    currentTime,
    duration,
    volume,
    rate,
    cues,
    activeCueIndex,
    activeCue,
    subtitleEnabled,
    subtitleLoading,
    subtitleError,
    currentTrack,
    currentIndex,
    hasSession,
    coverUrl,
    playTrack,
    toggle,
    prev,
    next,
    seek,
    stop,
  }
})
