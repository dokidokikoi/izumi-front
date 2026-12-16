<script setup lang="ts">
import type { Comic, ComicPageInfo } from '~/types'
import {
  ArrowLeft,
  ArrowLeftBold,
  ArrowRightBold,
  Close,
  DArrowLeft,
  DArrowRight,
  FullScreen,
  Grid,
  Picture,
  QuestionFilled,
  Reading,
  ScaleToOriginal,
  View,
} from '@element-plus/icons-vue'
import { useEventListener, useStorage } from '@vueuse/core'
import { ElMessage } from 'element-plus'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { comicApi, comicPageUrl, comicProgressUrl } from '~/apis/comic'
import { comicDisplayName } from '~/utils/comic'

type ReadMode = 'single' | 'double' | 'scroll'
type ReadDirection = 'ltr' | 'rtl'
type FitMode = 'height' | 'width'
type ReadQuality = 'original' | 'high' | 'medium' | 'low'

const route = useRoute()
const router = useRouter()

const comicId = computed(() => Number((route.params as { id: string }).id))

const comic = ref<Comic | null>(null)
const pages = ref<ComicPageInfo[]>([])
const loading = ref(true)
const error = ref('')

const currentPage = ref(0)
const pageCount = computed(() => pages.value.length)

const mode = useStorage<ReadMode>('comic-reader-mode', 'single')
const direction = useStorage<ReadDirection>('comic-reader-direction', 'ltr')
const fit = useStorage<FitMode>('comic-reader-fit', 'height')
const quality = useStorage<ReadQuality>('comic-reader-quality', 'original')
if (!['single', 'double', 'scroll'].includes(mode.value))
  mode.value = 'single'
if (!['ltr', 'rtl'].includes(direction.value))
  direction.value = 'ltr'
if (!['height', 'width'].includes(fit.value))
  fit.value = 'height'
if (!['original', 'high', 'medium', 'low'].includes(quality.value))
  quality.value = 'original'

const qualityOptions: { value: ReadQuality, label: string }[] = [
  { value: 'original', label: '原图' },
  { value: 'high', label: '高清' },
  { value: 'medium', label: '标准' },
  { value: 'low', label: '省流' },
]
const currentQualityLabel = computed(() => (
  qualityOptions.find(item => item.value === quality.value)?.label ?? '原图'
))

const rootRef = ref<HTMLElement | null>(null)
const controlsVisible = ref(true)
const showThumbs = ref(false)
const showHelp = ref(false)
const isFullscreen = ref(false)
const resumeNotice = ref(false)
const scrollContainer = ref<HTMLElement | null>(null)
const pageRefs = ref<Record<number, HTMLElement | null>>({})
const spinnerVisible = ref(false)

const imageState = reactive<Record<number, 'loading' | 'loaded' | 'error'>>({})
const retryNonce = reactive<Record<number, number>>({})

// 异步预加载后续页面，保留 Image 引用避免请求被提前回收
const PRELOAD_AHEAD = 3
const preloadCache = new Map<string, HTMLImageElement>()

let hideTimer: ReturnType<typeof setTimeout> | undefined
let spinnerTimer: ReturnType<typeof setTimeout> | undefined
let progressTimer: ReturnType<typeof setTimeout> | undefined
let resumeTimer: ReturnType<typeof setTimeout> | undefined
let scrollObserver: IntersectionObserver | null = null
let observerSuppressUntil = 0
let resumeTarget = -1
let lastSavedPage = -1
let suppressClick = false
let suppressClickTimer: ReturnType<typeof setTimeout> | undefined

const modes: { value: ReadMode, label: string }[] = [
  { value: 'single', label: '单页' },
  { value: 'double', label: '双页' },
  { value: 'scroll', label: '连续' },
]

const currentModeLabel = computed(() => modes.find(item => item.value === mode.value)?.label ?? '单页')

const spreadPages = computed(() => {
  if (mode.value !== 'double')
    return [currentPage.value]
  const start = currentPage.value - (currentPage.value % 2)
  return [start, start + 1].filter(index => index >= 0 && index < pageCount.value)
})

const pageLabel = computed(() => {
  if (!pageCount.value)
    return '0 / 0'
  if (mode.value === 'double' && spreadPages.value.length > 1) {
    const first = spreadPages.value[0]!
    const last = spreadPages.value[spreadPages.value.length - 1]!
    return `${first + 1}–${last + 1} / ${pageCount.value}`
  }
  return `${currentPage.value + 1} / ${pageCount.value}`
})

const progressPercent = computed(() => (
  pageCount.value > 1 ? Math.min(100, (currentPage.value / (pageCount.value - 1)) * 100) : 0
))
const progressStyle = computed(() => ({ '--range-progress': `${progressPercent.value}%` }))
const canPrev = computed(() => currentPage.value > 0)
const canNext = computed(() => {
  if (mode.value === 'scroll')
    return false
  if (mode.value === 'double')
    return currentPage.value + 2 < pageCount.value
  return currentPage.value < pageCount.value - 1
})

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function stateOf(index: number) {
  return imageState[index] ?? 'loading'
}

function pageSrc(index: number) {
  const base = comicPageUrl(comicId.value, index)
  const params = new URLSearchParams()
  params.set('quality', quality.value)
  const nonce = retryNonce[index]
  if (nonce)
    params.set('r', String(nonce))
  return `${base}?${params.toString()}`
}

// --- 图片加载 ---
function onPageImageLoad(index: number) {
  imageState[index] = 'loaded'
  if (index === currentPage.value) {
    spinnerVisible.value = false
    clearTimeout(spinnerTimer)
  }
  if (mode.value === 'scroll' && resumeTarget === index) {
    resumeTarget = -1
    observerSuppressUntil = Date.now() + 500
    scrollToPage(index)
  }
}

function onPageImageError(index: number) {
  imageState[index] = 'error'
  if (index === currentPage.value)
    spinnerVisible.value = false
}

function retryPage(index: number) {
  retryNonce[index] = (retryNonce[index] ?? 0) + 1
  imageState[index] = 'loading'
  if (index === currentPage.value) {
    spinnerVisible.value = false
    spinnerTimer = setTimeout(() => {
      if (stateOf(index) !== 'loaded')
        spinnerVisible.value = true
    }, 150)
  }
}

function preloadPage(index: number) {
  if (index < 0 || index >= pageCount.value)
    return
  const src = pageSrc(index)
  const cached = preloadCache.get(src)
  if (cached)
    return

  const image = new Image()
  image.decoding = 'async'
  ;(image as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'low'
  image.onload = () => {}
  image.onerror = () => {
    // 失败时移除缓存，后续回到该页可重新尝试
    if (preloadCache.get(src) === image)
      preloadCache.delete(src)
  }
  image.src = src
  preloadCache.set(src, image)
}

function preloadAround(index: number) {
  if (!pageCount.value)
    return
  // 异步预加载后续 3 张；双页模式下当前跨页已展示 index 与 index+1
  const firstOffset = mode.value === 'double' ? 2 : 1
  for (let offset = firstOffset; offset < firstOffset + PRELOAD_AHEAD; offset++)
    preloadPage(index + offset)
  // 顺手预加载上一页，回退更流畅
  preloadPage(index - (mode.value === 'double' ? 2 : 1))
}

function clearPreloadCache() {
  for (const image of preloadCache.values()) {
    image.onload = null
    image.onerror = null
  }
  preloadCache.clear()
}

// --- 导航 ---
function refreshControlsTimer() {
  if (controlsVisible.value)
    scheduleHideControls()
}

function scrollByViewport(directionMultiplier: number) {
  const container = scrollContainer.value
  if (!container)
    return
  container.scrollBy({ top: container.clientHeight * 0.85 * directionMultiplier, behavior: 'smooth' })
  refreshControlsTimer()
}

function goToPage(page: number) {
  const max = Math.max(pageCount.value - 1, 0)
  let target = clamp(page, 0, max)
  if (mode.value === 'double')
    target -= target % 2
  currentPage.value = target
  if (mode.value === 'scroll') {
    observerSuppressUntil = Date.now() + 600
    scrollToPage(target)
  }
  else if (mode.value === 'single' && fit.value === 'width') {
    // 适应宽度时换页后回到页面顶部
    scrollContainer.value?.scrollTo({ top: 0 })
  }
  spinnerVisible.value = false
  clearTimeout(spinnerTimer)
  refreshControlsTimer()
}

function goNext() {
  if (mode.value === 'scroll') {
    scrollByViewport(1)
    return
  }
  if (!canNext.value)
    return
  goToPage(currentPage.value + (mode.value === 'double' ? 2 : 1))
}

function goPrev() {
  if (mode.value === 'scroll') {
    scrollByViewport(-1)
    return
  }
  if (!canPrev.value)
    return
  goToPage(currentPage.value - (mode.value === 'double' ? 2 : 1))
}

function onSliderInput(event: Event) {
  goToPage(Number((event.target as HTMLInputElement).value))
}

function jumpToPage(index: number) {
  showThumbs.value = false
  goToPage(index)
}

function isCurrentIndex(index: number) {
  return mode.value === 'double' ? spreadPages.value.includes(index) : index === currentPage.value
}

function restartFromBeginning() {
  resumeNotice.value = false
  goToPage(0)
}

// --- 阅读进度 ---
function scheduleProgressSave() {
  clearTimeout(progressTimer)
  progressTimer = setTimeout(() => void saveProgress(), 900)
}

async function saveProgress() {
  if (!comicId.value || currentPage.value === lastSavedPage)
    return
  const page = currentPage.value
  lastSavedPage = page
  try {
    await comicApi.updateProgress(comicId.value, page)
  }
  catch {
    lastSavedPage = -1
  }
}

function saveProgressOnExit() {
  clearTimeout(progressTimer)
  if (!comicId.value || currentPage.value === lastSavedPage)
    return
  lastSavedPage = currentPage.value
  fetch(comicProgressUrl(comicId.value), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ page: currentPage.value }),
    keepalive: true,
  }).catch(() => {})
}

// --- 滚动模式 ---
function setPageRef(index: number, el: unknown) {
  const node = el as HTMLElement | null
  if (node)
    pageRefs.value[index] = node
  else
    delete pageRefs.value[index]
}

function scrollToPage(index: number) {
  const container = scrollContainer.value
  const el = pageRefs.value[index]
  if (!container || !el)
    return
  const top = el.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop
  container.scrollTo({ top, behavior: 'auto' })
}

function disconnectScrollObserver() {
  scrollObserver?.disconnect()
  scrollObserver = null
}

function setupScrollObserver() {
  disconnectScrollObserver()
  if (mode.value !== 'scroll' || !scrollContainer.value)
    return
  scrollObserver = new IntersectionObserver((entries) => {
    if (Date.now() < observerSuppressUntil)
      return
    const center = window.innerHeight / 2
    let best = -1
    let bestDistance = Number.POSITIVE_INFINITY
    for (const entry of entries) {
      if (!entry.isIntersecting)
        continue
      const rect = entry.target.getBoundingClientRect()
      const distance = Math.abs(rect.top + rect.height / 2 - center)
      if (distance < bestDistance) {
        bestDistance = distance
        best = Number((entry.target as HTMLElement).dataset.page)
      }
    }
    if (best >= 0 && best !== currentPage.value)
      currentPage.value = best
  }, {
    root: scrollContainer.value,
    rootMargin: '-40% 0px -40% 0px',
    threshold: 0,
  })
  for (const el of Object.values(pageRefs.value)) {
    if (el)
      scrollObserver.observe(el)
  }
}

// --- 控制栏显隐 ---
function clearHideTimer() {
  clearTimeout(hideTimer)
}

function scheduleHideControls(delay = 2600) {
  clearHideTimer()
  if (showThumbs.value || showHelp.value)
    return
  hideTimer = setTimeout(() => {
    if (!showThumbs.value && !showHelp.value)
      controlsVisible.value = false
  }, delay)
}

function pokeControls() {
  controlsVisible.value = true
  scheduleHideControls()
}

function pinControls() {
  clearHideTimer()
  controlsVisible.value = true
}

function unpinControls() {
  scheduleHideControls(900)
}

function toggleControls() {
  controlsVisible.value = !controlsVisible.value
  if (controlsVisible.value)
    scheduleHideControls()
  else
    clearHideTimer()
}

// --- 模式 / 方向 / 全屏 ---
function setMode(value: ReadMode) {
  mode.value = value
  pokeControls()
}

function setQuality(value: ReadQuality) {
  if (quality.value === value)
    return
  quality.value = value
  pokeControls()
}

function cycleMode() {
  const order: ReadMode[] = ['single', 'double', 'scroll']
  mode.value = order[(order.indexOf(mode.value) + 1) % order.length]!
  pokeControls()
}

function toggleDirection() {
  direction.value = direction.value === 'ltr' ? 'rtl' : 'ltr'
  pokeControls()
}

function toggleFit() {
  fit.value = fit.value === 'height' ? 'width' : 'height'
  pokeControls()
}

function toggleFullscreen() {
  if (typeof document === 'undefined')
    return
  if (document.fullscreenElement) {
    void document.exitFullscreen()
    return
  }
  const request = document.documentElement.requestFullscreen
  if (!request) {
    ElMessage.warning('当前浏览器不支持全屏')
    return
  }
  void request.call(document.documentElement).catch(() => ElMessage.warning('当前浏览器不支持全屏'))
}

function toggleThumbs() {
  showThumbs.value = !showThumbs.value
  showHelp.value = false
  pokeControls()
}

function toggleHelp() {
  showHelp.value = !showHelp.value
  showThumbs.value = false
  pokeControls()
}

function exitReader() {
  if (window.history.state?.back)
    router.back()
  else
    router.push('/comics')
}

// --- 交互 ---
function onViewportClick(event: MouseEvent) {
  if (suppressClick)
    return
  const target = event.target as HTMLElement | null
  if (target?.closest('[data-reader-interactive]'))
    return
  if (mode.value === 'scroll') {
    toggleControls()
    return
  }
  const ratio = event.clientX / window.innerWidth
  if (ratio < 0.33) {
    if (direction.value === 'rtl')
      goNext()
    else
      goPrev()
    return
  }
  if (ratio > 0.67) {
    if (direction.value === 'rtl')
      goPrev()
    else
      goNext()
    return
  }
  toggleControls()
}

let touchStartX = 0
let touchStartY = 0
let touchStartTime = 0
let multiTouch = false

function onTouchStart(event: TouchEvent) {
  const touch = event.changedTouches[0]
  if (!touch)
    return
  multiTouch = event.touches.length > 1
  touchStartX = touch.clientX
  touchStartY = touch.clientY
  touchStartTime = Date.now()
}

function onTouchEnd(event: TouchEvent) {
  if (mode.value === 'scroll')
    return
  if (multiTouch || event.touches.length > 0) {
    multiTouch = false
    return
  }
  const touch = event.changedTouches[0]
  if (!touch)
    return
  const dx = touch.clientX - touchStartX
  const dy = touch.clientY - touchStartY
  if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4 || Date.now() - touchStartTime > 800)
    return
  suppressClick = true
  clearTimeout(suppressClickTimer)
  suppressClickTimer = setTimeout(() => {
    suppressClick = false
  }, 400)
  const forward = direction.value === 'ltr' ? dx < 0 : dx > 0
  if (forward)
    goNext()
  else
    goPrev()
}

let wheelAccum = 0
let wheelResetTimer: ReturnType<typeof setTimeout> | undefined
let lastWheelNav = 0

function onWheel(event: WheelEvent) {
  if (mode.value === 'scroll' || (mode.value === 'single' && fit.value === 'width'))
    return
  if (Math.abs(event.deltaY) < 1)
    return
  if (Date.now() - lastWheelNav < 320)
    return
  wheelAccum += event.deltaY
  clearTimeout(wheelResetTimer)
  wheelResetTimer = setTimeout(() => {
    wheelAccum = 0
  }, 180)
  if (Math.abs(wheelAccum) >= 45) {
    if (wheelAccum > 0)
      goNext()
    else
      goPrev()
    wheelAccum = 0
    lastWheelNav = Date.now()
  }
}

function onKeyDown(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable))
    return
  // 焦点在按钮/链接上时，空格交给原生按键处理，避免一次翻两页
  if (event.key === ' ' && target && (target.tagName === 'BUTTON' || target.tagName === 'A'))
    return

  if (event.key === 'Escape') {
    event.preventDefault()
    if (showThumbs.value) {
      showThumbs.value = false
      return
    }
    if (showHelp.value) {
      showHelp.value = false
      return
    }
    if (document.fullscreenElement) {
      void document.exitFullscreen()
      return
    }
    exitReader()
    return
  }

  if (event.key === 'f' || event.key === 'F') {
    event.preventDefault()
    toggleFullscreen()
    return
  }
  if ((event.key === 't' || event.key === 'T') && !event.ctrlKey && !event.metaKey) {
    event.preventDefault()
    toggleThumbs()
    return
  }
  if ((event.key === 'm' || event.key === 'M') && !event.ctrlKey && !event.metaKey) {
    event.preventDefault()
    cycleMode()
    return
  }
  if (event.key === '?' || (event.key === '/' && event.shiftKey)) {
    event.preventDefault()
    toggleHelp()
    return
  }

  if (mode.value === 'scroll') {
    const container = scrollContainer.value
    if (!container)
      return
    const step = container.clientHeight * 0.85
    switch (event.key) {
      case 'ArrowDown':
      case 'PageDown':
      case ' ':
        event.preventDefault()
        container.scrollBy({ top: step, behavior: 'smooth' })
        break
      case 'ArrowUp':
      case 'PageUp':
        event.preventDefault()
        container.scrollBy({ top: -step, behavior: 'smooth' })
        break
      case 'Home':
        event.preventDefault()
        container.scrollTo({ top: 0, behavior: 'smooth' })
        break
      case 'End':
        event.preventDefault()
        container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' })
        break
    }
    return
  }

  switch (event.key) {
    case 'ArrowLeft':
      event.preventDefault()
      if (direction.value === 'rtl')
        goNext()
      else
        goPrev()
      break
    case 'ArrowRight':
      event.preventDefault()
      if (direction.value === 'rtl')
        goPrev()
      else
        goNext()
      break
    case 'ArrowUp':
    case 'PageUp':
      event.preventDefault()
      goPrev()
      break
    case 'ArrowDown':
    case 'PageDown':
      event.preventDefault()
      goNext()
      break
    case ' ':
      event.preventDefault()
      if (event.shiftKey)
        goPrev()
      else
        goNext()
      break
    case 'Home':
      event.preventDefault()
      goToPage(0)
      break
    case 'End':
      event.preventDefault()
      goToPage(pageCount.value - 1)
      break
  }
}

// --- 数据加载 ---
function showResumeNotice() {
  resumeNotice.value = true
  clearTimeout(resumeTimer)
  resumeTimer = setTimeout(() => {
    resumeNotice.value = false
  }, 6000)
}

async function loadComic() {
  loading.value = true
  error.value = ''
  pages.value = []
  currentPage.value = 0
  for (const key of Object.keys(imageState))
    delete imageState[Number(key)]
  for (const key of Object.keys(retryNonce))
    delete retryNonce[Number(key)]
  clearPreloadCache()

  try {
    const [comicRes, pagesRes] = await Promise.all([
      comicApi.get(comicId.value),
      comicApi.pages(comicId.value),
    ])
    comic.value = comicRes.data
    const data = pagesRes.data
    const list = data?.pages ?? []
    if (!list.length) {
      error.value = '该漫画没有可读页面'
      return
    }
    pages.value = list
    const requested = Number(route.query.page)
    const hasRequested = Number.isFinite(requested) && requested > 1
    const resumePage = hasRequested ? requested - 1 : (data.last_read_page ?? 0)
    currentPage.value = clamp(resumePage, 0, list.length - 1)
    if (!hasRequested && data.last_read_page > 0)
      showResumeNotice()
  }
  catch {
    error.value = '漫画加载失败，请稍后重试'
  }
  finally {
    loading.value = false
  }

  if (error.value || !pages.value.length)
    return

  await nextTick()
  lastSavedPage = currentPage.value
  if (mode.value === 'scroll') {
    resumeTarget = currentPage.value
    observerSuppressUntil = Date.now() + 1000
    scrollToPage(currentPage.value)
    setupScrollObserver()
  }
  preloadAround(currentPage.value)
  scheduleHideControls(3500)
}

watch(currentPage, () => {
  scheduleProgressSave()
  preloadAround(currentPage.value)
})

watch(mode, async (value) => {
  if (value === 'double')
    currentPage.value -= currentPage.value % 2
  await nextTick()
  disconnectScrollObserver()
  if (value === 'scroll') {
    resumeTarget = -1
    observerSuppressUntil = Date.now() + 800
    setupScrollObserver()
    scrollToPage(currentPage.value)
  }
  else {
    preloadAround(currentPage.value)
  }
})

watch(pages, async () => {
  await nextTick()
  if (!loading.value)
    setupScrollObserver()
})

watch([showThumbs, showHelp], ([thumbs, help]) => {
  if (thumbs || help)
    clearHideTimer()
  else
    scheduleHideControls()
})

watch(currentPage, () => {
  spinnerVisible.value = false
  clearTimeout(spinnerTimer)
  if (stateOf(currentPage.value) !== 'loaded') {
    spinnerTimer = setTimeout(() => {
      if (stateOf(currentPage.value) !== 'loaded')
        spinnerVisible.value = true
    }, 180)
  }
})

watch(quality, () => {
  for (const key of Object.keys(imageState))
    delete imageState[Number(key)]
  for (const key of Object.keys(retryNonce))
    delete retryNonce[Number(key)]
  clearPreloadCache()
  spinnerVisible.value = false
  clearTimeout(spinnerTimer)
  spinnerTimer = setTimeout(() => {
    if (stateOf(currentPage.value) !== 'loaded')
      spinnerVisible.value = true
  }, 180)
  preloadAround(currentPage.value)
})

watch(comicId, () => void loadComic())

useEventListener(window, 'keydown', onKeyDown)
useEventListener(document, 'fullscreenchange', () => {
  isFullscreen.value = !!document.fullscreenElement
})
useEventListener(window, 'beforeunload', saveProgressOnExit)

useHead({
  title: () => comic.value ? `${comicDisplayName(comic.value)} · 阅读` : '漫画阅读',
})

onMounted(() => {
  // 把键盘焦点放到阅读层，避免 Tab 落到背后被遮住的导航上
  rootRef.value?.focus({ preventScroll: true })
  void loadComic()
})

onBeforeUnmount(() => {
  saveProgressOnExit()
  clearPreloadCache()
  clearTimeout(hideTimer)
  clearTimeout(spinnerTimer)
  clearTimeout(progressTimer)
  clearTimeout(resumeTimer)
  clearTimeout(wheelResetTimer)
  clearTimeout(suppressClickTimer)
  disconnectScrollObserver()
})
</script>

<template>
  <!-- 固定定位覆盖整个应用，形成沉浸式阅读层（路由分组会继承默认布局） -->
  <div
    ref="rootRef"
    tabindex="-1"
    class="reader-root fixed inset-0 z-[500] h-full w-full select-none overflow-hidden bg-[#0a0a0d] text-white outline-none"
    @mousemove="pokeControls"
  >
    <!-- 加载中 -->
    <div v-if="loading" class="h-full flex flex-col items-center justify-center gap-4">
      <span class="reader-spinner h-10 w-10" />
      <p class="text-sm text-white/60">
        正在加载漫画…
      </p>
    </div>

    <!-- 错误 -->
    <div v-else-if="error || !pages.length" class="h-full flex flex-col items-center justify-center gap-4 px-6 text-center">
      <div class="h-16 w-16 flex items-center justify-center rounded-2xl bg-white/5 text-white/40">
        <el-icon :size="30">
          <Reading />
        </el-icon>
      </div>
      <p class="text-sm text-white/70">
        {{ error || '没有可读页面' }}
      </p>
      <div class="flex items-center gap-2">
        <button type="button" class="reader-chip" @click="exitReader">
          返回漫画库
        </button>
        <button type="button" class="reader-chip reader-chip-accent" @click="loadComic">
          重试
        </button>
      </div>
    </div>

    <template v-else>
      <!-- 阅读视口 -->
      <div
        ref="scrollContainer"
        data-test="reader-viewport"
        class="absolute inset-0 z-0"
        :class="[
          mode === 'scroll' || (mode === 'single' && fit === 'width') ? 'overflow-y-auto' : 'overflow-hidden',
          mode === 'scroll' && 'overscroll-contain',
        ]"
        @click="onViewportClick"
        @touchstart.passive="onTouchStart"
        @touchend.passive="onTouchEnd"
        @wheel="onWheel"
      >
        <!-- 单页 -->
        <div v-if="mode === 'single'" class="min-h-full w-full" :class="fit === 'width' ? 'py-0' : 'p-0 sm:p-2'">
          <div class="min-h-full flex justify-center" :class="fit === 'width' ? '' : 'items-center'">
            <div v-if="stateOf(currentPage) === 'error'" class="my-auto flex flex-col items-center gap-3 py-20 text-white/60">
              <p class="text-sm">
                第 {{ currentPage + 1 }} 页加载失败
              </p>
              <button type="button" class="reader-chip reader-chip-accent" data-reader-interactive @click.stop="retryPage(currentPage)">
                重试
              </button>
            </div>
            <img
              v-else
              :key="`single-${currentPage}-${retryNonce[currentPage] ?? 0}`"
              :src="pageSrc(currentPage)"
              :alt="pages[currentPage]?.name || `第 ${currentPage + 1} 页`"
              draggable="false"
              decoding="async"
              data-test="reader-image"
              class="reader-image"
              :class="fit === 'width'
                ? 'mx-auto w-full max-w-[1100px] h-auto'
                : 'max-h-[100vh] max-w-full object-contain'"
              @load="onPageImageLoad(currentPage)"
              @error="onPageImageError(currentPage)"
            >
          </div>
        </div>

        <!-- 双页 -->
        <div
          v-else-if="mode === 'double'"
          class="h-full w-full flex items-center justify-center gap-1 p-1"
          :class="direction === 'rtl' ? 'flex-row-reverse' : 'flex-row'"
        >
          <div
            v-for="index in spreadPages"
            :key="index"
            class="relative h-full min-w-0 flex flex-1 items-center justify-center"
          >
            <img
              v-if="stateOf(index) !== 'error'"
              :src="pageSrc(index)"
              :alt="pages[index]?.name || `第 ${index + 1} 页`"
              draggable="false"
              decoding="async"
              data-test="reader-image"
              class="reader-image max-h-full max-w-full object-contain"
              @load="onPageImageLoad(index)"
              @error="onPageImageError(index)"
            >
            <div v-else class="flex flex-col items-center gap-2 text-white/50">
              <p class="text-xs">
                第 {{ index + 1 }} 页加载失败
              </p>
              <button type="button" class="reader-chip reader-chip-accent" data-reader-interactive @click.stop="retryPage(index)">
                重试
              </button>
            </div>
            <span class="pointer-events-none absolute bottom-2 right-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white/70">
              {{ index + 1 }}
            </span>
          </div>
        </div>

        <!-- 连续滚动 -->
        <div v-else class="mx-auto max-w-[900px] w-full">
          <div
            v-for="page in pages"
            :key="page.index"
            :ref="el => setPageRef(page.index, el)"
            :data-page="page.index"
            class="relative w-full bg-white/[0.02]"
            :style="stateOf(page.index) === 'loaded' ? undefined : { aspectRatio: '2 / 3' }"
          >
            <img
              v-if="stateOf(page.index) !== 'error'"
              :src="pageSrc(page.index)"
              :alt="page.name"
              loading="lazy"
              decoding="async"
              draggable="false"
              data-test="reader-image"
              class="reader-image block h-auto w-full"
              @load="onPageImageLoad(page.index)"
              @error="onPageImageError(page.index)"
            >
            <div
              v-if="stateOf(page.index) === 'error'"
              class="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-white/60"
            >
              <p class="text-xs">
                第 {{ page.index + 1 }} 页加载失败
              </p>
              <button type="button" class="reader-chip reader-chip-accent" data-reader-interactive @click.stop="retryPage(page.index)">
                重试
              </button>
            </div>
            <span class="pointer-events-none absolute right-2 top-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white/70">
              {{ page.index + 1 }}
            </span>
          </div>
        </div>
      </div>

      <!-- 单页/双页加载指示 -->
      <div
        v-if="spinnerVisible && (mode !== 'scroll') && stateOf(currentPage) !== 'loaded'"
        class="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2"
      >
        <span class="reader-spinner h-9 w-9" />
      </div>

      <!-- 顶部栏 -->
      <Transition name="reader-fade">
        <header
          v-show="controlsVisible"
          class="absolute inset-x-0 top-0 z-40 from-black/85 via-black/45 to-transparent bg-gradient-to-b px-3 pb-8 sm:px-5"
          style="padding-top: calc(env(safe-area-inset-top, 0px) + 10px);"
          @mousemove.stop="pinControls"
          @mouseenter="pinControls"
          @mouseleave="unpinControls"
        >
          <div class="flex items-center gap-2">
            <button type="button" class="reader-btn" title="返回" aria-label="返回" @click="exitReader">
              <el-icon :size="18">
                <ArrowLeft />
              </el-icon>
            </button>

            <div class="min-w-0 flex-1">
              <p class="truncate text-sm text-white/95 font-semibold">
                {{ comic ? comicDisplayName(comic) : '漫画阅读' }}
              </p>
              <p data-test="reader-page-label" aria-live="polite" class="text-[11px] text-white/55">
                {{ pageLabel }}
              </p>
            </div>

            <div class="flex items-center gap-1">
              <!-- 模式（桌面端分段，移动端循环切换） -->
              <div class="hidden items-center rounded-lg bg-white/10 p-0.5 sm:flex">
                <button
                  v-for="item in modes"
                  :key="item.value"
                  type="button"
                  class="rounded-md px-2 py-1 text-[11px] transition"
                  :class="mode === item.value ? 'bg-white/90 text-black font-medium' : 'text-white/70 hover:text-white'"
                  @click="setMode(item.value)"
                >
                  {{ item.label }}
                </button>
              </div>
              <button type="button" class="reader-btn sm:hidden" :title="`切换阅读模式（当前：${currentModeLabel}）`" aria-label="切换阅读模式" @click="cycleMode">
                <el-icon :size="17">
                  <View />
                </el-icon>
              </button>

              <!-- 阅读方向 -->
              <button
                type="button"
                class="reader-btn"
                :title="direction === 'rtl' ? '阅读方向：右 → 左' : '阅读方向：左 → 右'"
                :aria-label="direction === 'rtl' ? '切换为从左到右' : '切换为从右到左'"
                @click="toggleDirection"
              >
                <el-icon :size="17">
                  <component :is="direction === 'rtl' ? DArrowLeft : DArrowRight" />
                </el-icon>
              </button>

              <!-- 适配模式（仅单页） -->
              <button
                v-if="mode === 'single'"
                type="button"
                class="reader-btn"
                :title="fit === 'height' ? '适应高度（点击切换为适应宽度）' : '适应宽度（点击切换为适应高度）'"
                aria-label="切换适配模式"
                @click="toggleFit"
              >
                <el-icon :size="17">
                  <ScaleToOriginal />
                </el-icon>
              </button>

              <!-- 图片质量 -->
              <el-dropdown trigger="click" @command="setQuality">
                <button
                  type="button"
                  class="reader-btn reader-btn-text"
                  data-test="reader-quality"
                  :title="`图片质量：${currentQualityLabel}`"
                  aria-label="调整图片质量"
                >
                  <el-icon :size="15">
                    <Picture />
                  </el-icon>
                  <span class="hidden sm:inline">{{ currentQualityLabel }}</span>
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item
                      v-for="item in qualityOptions"
                      :key="item.value"
                      :command="item.value"
                      :disabled="quality === item.value"
                    >
                      {{ item.label }}
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>

              <!-- 缩略图 -->
              <button type="button" class="reader-btn" title="页面缩略图 (T)" aria-label="页面缩略图" @click="toggleThumbs">
                <el-icon :size="17">
                  <Grid />
                </el-icon>
              </button>

              <!-- 全屏 -->
              <button type="button" class="reader-btn" :title="isFullscreen ? '退出全屏 (F)' : '全屏 (F)'" aria-label="切换全屏" @click="toggleFullscreen">
                <el-icon :size="17">
                  <FullScreen />
                </el-icon>
              </button>

              <!-- 帮助 -->
              <button type="button" class="reader-btn hidden sm:inline-flex" title="快捷键帮助 (?)" aria-label="快捷键帮助" @click="toggleHelp">
                <el-icon :size="16">
                  <QuestionFilled />
                </el-icon>
              </button>
            </div>
          </div>
        </header>
      </Transition>

      <!-- 底部栏 -->
      <Transition name="reader-fade">
        <footer
          v-show="controlsVisible"
          class="absolute inset-x-0 bottom-0 z-40 from-black/85 via-black/45 to-transparent bg-gradient-to-t px-3 pb-2 pt-8 sm:px-6"
          style="padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 8px);"
          @mousemove.stop="pinControls"
          @mouseenter="pinControls"
          @mouseleave="unpinControls"
        >
          <div class="flex items-center gap-2 sm:gap-3">
            <button type="button" class="reader-btn" :disabled="!canPrev" aria-label="上一页" @click="goPrev">
              <el-icon :size="18">
                <ArrowLeftBold />
              </el-icon>
            </button>

            <span class="shrink-0 whitespace-nowrap text-center text-[11px] text-white/70 font-mono tabular-nums">
              {{ pageLabel }}
            </span>

            <input
              type="range"
              class="reader-range flex-1"
              min="0"
              :max="Math.max(pageCount - 1, 0)"
              step="1"
              :value="currentPage"
              :style="progressStyle"
              aria-label="阅读进度"
              @input="onSliderInput"
            >

            <button type="button" class="reader-btn" :disabled="!canNext && mode !== 'scroll'" aria-label="下一页" @click="goNext">
              <el-icon :size="18">
                <ArrowRightBold />
              </el-icon>
            </button>
          </div>
        </footer>
      </Transition>

      <!-- 恢复阅读位置提示 -->
      <Transition name="reader-fade">
        <div
          v-if="resumeNotice"
          class="absolute bottom-20 left-1/2 z-30 max-w-[92vw] flex items-center gap-3 border border-white/10 rounded-full bg-black/80 px-4 py-2 text-[11px] text-white/75 backdrop-blur -translate-x-1/2"
        >
          <span>已继续上次阅读 · 第 {{ currentPage + 1 }} 页</span>
          <button type="button" class="text-primary font-medium" @click="restartFromBeginning">
            从头开始
          </button>
        </div>
      </Transition>

      <!-- 缩略图 -->
      <div
        v-if="showThumbs"
        data-test="reader-thumbs"
        class="absolute inset-x-0 bottom-0 z-50 border-t border-white/10 bg-[#121218]/97 backdrop-blur"
        data-reader-interactive
      >
        <div class="flex items-center justify-between px-4 py-2.5">
          <span class="text-sm text-white/90 font-medium">页面 · {{ pageCount }}</span>
          <button type="button" class="reader-btn" aria-label="关闭缩略图" @click="showThumbs = false">
            <el-icon :size="17">
              <Close />
            </el-icon>
          </button>
        </div>
        <div class="grid grid-cols-4 max-h-[40vh] gap-2 overflow-y-auto px-3 pb-3 lg:grid-cols-12 sm:grid-cols-8">
          <button
            v-for="page in pages"
            :key="page.index"
            type="button"
            data-test="reader-thumb"
            class="group relative overflow-hidden rounded-md bg-white/5 ring-1 ring-transparent transition hover:ring-white/30"
            :class="isCurrentIndex(page.index) ? 'ring-2 ring-primary' : ''"
            :aria-label="`跳转到第 ${page.index + 1} 页`"
            @click="jumpToPage(page.index)"
          >
            <img
              :src="pageSrc(page.index)"
              :alt="`第 ${page.index + 1} 页缩略图`"
              loading="lazy"
              decoding="async"
              class="block h-auto w-full"
            >
            <span class="absolute bottom-0.5 right-1 rounded bg-black/65 px-1 text-[9px] text-white/80">
              {{ page.index + 1 }}
            </span>
          </button>
        </div>
      </div>

      <!-- 快捷键帮助 -->
      <Transition name="reader-fade">
        <div
          v-if="showHelp"
          class="absolute inset-0 z-60 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          data-reader-interactive
          @click.self="showHelp = false"
        >
          <div class="max-w-md w-full border border-white/10 rounded-2xl bg-[#16161d] p-5 shadow-2xl">
            <div class="mb-4 flex items-center justify-between">
              <h2 class="text-base text-white font-semibold">
                阅读快捷键
              </h2>
              <button type="button" class="reader-btn" aria-label="关闭帮助" @click="showHelp = false">
                <el-icon :size="16">
                  <Close />
                </el-icon>
              </button>
            </div>
            <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-xs">
              <dt class="text-white/90 font-mono">
                ← / →
              </dt>
              <dd class="text-white/55">
                上一页 / 下一页（随阅读方向翻转）
              </dd>
              <dt class="text-white/90 font-mono">
                Space
              </dt>
              <dd class="text-white/55">
                下一页，Shift + Space 上一页
              </dd>
              <dt class="text-white/90 font-mono">
                ↑ / ↓
              </dt>
              <dd class="text-white/55">
                上一页 / 下一页（连续模式为滚动）
              </dd>
              <dt class="text-white/90 font-mono">
                Home / End
              </dt>
              <dd class="text-white/55">
                第一页 / 最后一页
              </dd>
              <dt class="text-white/90 font-mono">
                M
              </dt>
              <dd class="text-white/55">
                切换单页 / 双页 / 连续模式
              </dd>
              <dt class="text-white/90 font-mono">
                T
              </dt>
              <dd class="text-white/55">
                打开页面缩略图
              </dd>
              <dt class="text-white/90 font-mono">
                F
              </dt>
              <dd class="text-white/55">
                全屏 / 退出全屏
              </dd>
              <dt class="text-white/90 font-mono">
                Esc
              </dt>
              <dd class="text-white/55">
                关闭面板 / 退出全屏 / 返回
              </dd>
            </dl>
            <p class="mt-4 border-t border-white/10 pt-3 text-[11px] text-white/40">
              触屏：左右滑动翻页，轻点屏幕两侧翻页，轻点中间显示/隐藏工具栏；双指缩放由浏览器接管。
            </p>
            <p class="mt-1 text-[11px] text-white/40">
              鼠标：点击屏幕左右两侧翻页，滚轮翻页；中间可显示/隐藏工具栏。
            </p>
          </div>
        </div>
      </Transition>

      <!-- 隐藏工具栏时的微型进度 -->
      <div v-if="!controlsVisible && progressPercent > 0" class="pointer-events-none absolute bottom-0 left-0 right-0 h-0.5 bg-white/10">
        <div class="h-full bg-primary transition-all" :style="{ width: `${progressPercent}%` }" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.reader-btn {
  display: inline-flex;
  height: 34px;
  width: 34px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border-radius: 10px;
  color: rgb(255 255 255 / 72%);
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    opacity 0.15s ease;
}

.reader-btn-text {
  width: auto;
  padding: 0 8px;
  font-size: 11px;
}

.reader-btn:hover:not(:disabled) {
  background: rgb(255 255 255 / 10%);
  color: #fff;
}

.reader-btn:disabled {
  cursor: default;
  opacity: 0.3;
}

.reader-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  border: 1px solid rgb(255 255 255 / 12%);
  border-radius: 9999px;
  background: rgb(255 255 255 / 6%);
  padding: 0.375rem 0.875rem;
  font-size: 0.75rem;
  color: rgb(255 255 255 / 75%);
  transition: background-color 0.15s ease;
}

.reader-chip:hover {
  background: rgb(255 255 255 / 12%);
}

.reader-chip-accent {
  border-color: transparent;
  background-image: linear-gradient(135deg, rgba(var(--c-primary), 1), rgba(var(--c-primary-hover), 1));
  color: rgb(var(--c-text-on-primary));
}

.reader-image {
  -webkit-user-drag: none;
}

.reader-spinner {
  display: inline-block;
  border: 2px solid rgb(255 255 255 / 15%);
  border-top-color: rgb(var(--c-primary));
  border-radius: 9999px;
  animation: reader-spin 0.8s linear infinite;
}

@keyframes reader-spin {
  to {
    transform: rotate(360deg);
  }
}

.reader-range {
  appearance: none;
  height: 4px;
  border-radius: 999px;
  outline: none;
  cursor: pointer;
  background: linear-gradient(
    to right,
    rgb(var(--c-primary)) 0%,
    rgb(var(--c-primary)) var(--range-progress),
    rgb(255 255 255 / 18%) var(--range-progress),
    rgb(255 255 255 / 18%) 100%
  );
}

.reader-range::-webkit-slider-thumb {
  appearance: none;
  width: 13px;
  height: 13px;
  border: 2px solid rgb(var(--c-primary));
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 4px rgb(0 0 0 / 40%);
}

.reader-range::-moz-range-thumb {
  width: 11px;
  height: 11px;
  border: 2px solid rgb(var(--c-primary));
  border-radius: 50%;
  background: #fff;
}

.reader-fade-enter-active,
.reader-fade-leave-active {
  transition: opacity 0.2s ease;
}

.reader-fade-enter-from,
.reader-fade-leave-to {
  opacity: 0;
}

/* 隐藏滚动条但保留滚动能力 */
.reader-root ::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

.reader-root ::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: rgb(255 255 255 / 15%);
}

.reader-root ::-webkit-scrollbar-track {
  background: transparent;
}
</style>
