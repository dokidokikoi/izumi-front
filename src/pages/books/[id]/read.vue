<script setup lang="ts">
import type { Book } from '~/types'
import type { FlatTocItem, TocLike } from '~/utils/book'
import {
  ArrowLeft,
  ArrowLeftBold,
  ArrowRightBold,
  Close,
  Download,
  FullScreen,
  List,
  Reading,
  Setting,
  ZoomIn,
  ZoomOut,
} from '@element-plus/icons-vue'
import { useEventListener, useStorage } from '@vueuse/core'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&url'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { bookApi, bookDownloadUrl, bookFileUrl, bookProgressUrl } from '~/apis/book'
import {
  bookAuthorLabel,
  bookDisplayName,
  bookFormatLabel,
  bookFormatOf,
  clampProgress,
  flattenToc,
  getBooksReturnPath,
  pdfPageFromProgress,
  pdfProgressFromPage,
} from '~/utils/book'

interface FoliateViewEl extends HTMLElement {
  open: (book: any) => Promise<void>
  close: () => void
  goTo: (target: any) => Promise<any>
  goToFraction: (fraction: number) => Promise<void>
  goLeft: () => Promise<void>
  goRight: () => Promise<void>
  next: (distance?: number) => Promise<void>
  prev: (distance?: number) => Promise<void>
  renderer?: HTMLElement & {
    atStart?: boolean
    atEnd?: boolean
    setStyles?: (styles: string | string[]) => void
    render?: () => void
    setAttribute: (name: string, value: string) => void
  }
  book?: {
    toc?: TocLike[]
    dir?: string
    sections?: any[]
  }
}

type Engine = '' | 'foliate' | 'pdf' | 'txt' | 'unsupported'
type ReaderThemeKey = 'light' | 'paper' | 'sepia' | 'green' | 'dark'
type FontFamilyKey = 'serif' | 'sans'
type FlowMode = 'paginated' | 'scrolled'
type PdfFitMode = 'width' | 'page'

interface ReaderTheme {
  key: ReaderThemeKey
  label: string
  bg: string
  fg: string
  muted: string
  border: string
  accent: string
}

const themes: ReaderTheme[] = [
  { key: 'paper', label: '纸白', bg: '#faf8f3', fg: '#2c2824', muted: '#7a7267', border: 'rgba(44, 40, 36, 0.12)', accent: '#8b5e3c' },
  { key: 'light', label: '明亮', bg: '#ffffff', fg: '#1f2937', muted: '#6b7280', border: 'rgba(31, 41, 55, 0.12)', accent: '#3b82f6' },
  { key: 'sepia', label: '护眼', bg: '#f4ecd8', fg: '#4b3b2b', muted: '#8a775d', border: 'rgba(75, 59, 43, 0.15)', accent: '#a0522d' },
  { key: 'green', label: '灰绿', bg: '#e3eddf', fg: '#2d3a2a', muted: '#64745f', border: 'rgba(45, 58, 42, 0.15)', accent: '#4d7c4a' },
  { key: 'dark', label: '夜间', bg: '#181a1f', fg: '#e6e2da', muted: '#9e9a92', border: 'rgba(230, 226, 218, 0.16)', accent: '#8ab4f8' },
]

const route = useRoute()
const router = useRouter()
const bookId = computed(() => Number((route.params as { id: string }).id))

const rootRef = ref<HTMLElement | null>(null)
const foliateContainer = ref<HTMLElement | null>(null)
const pdfContainer = ref<HTMLElement | null>(null)
const pdfCanvas = ref<HTMLCanvasElement | null>(null)
const txtScrollRef = ref<HTMLElement | null>(null)

const book = ref<Book | null>(null)
const loading = ref(true)
const error = ref('')
const engine = ref<Engine>('')
const isFullscreen = ref(false)
const foliateRtl = ref(false)
// foliate 分页器提供精确的起止位置，避免按字节进度（章节大小差异大时可能不足 1%）误禁用翻页按钮
const foliateHasBounds = ref(false)
const foliateAtStart = ref(true)
const foliateAtEnd = ref(false)

const themeKey = useStorage<ReaderThemeKey>('book-reader-theme', 'paper')
const fontSize = useStorage<number>('book-reader-font-size', 18)
const lineHeight = useStorage<number>('book-reader-line-height', 1.8)
const fontFamily = useStorage<FontFamilyKey>('book-reader-font-family', 'serif')
const flow = useStorage<FlowMode>('book-reader-flow', 'paginated')
const pdfFit = useStorage<PdfFitMode>('book-reader-pdf-fit', 'width')
const pdfZoom = useStorage<number>('book-reader-pdf-zoom', 1)

if (!themes.some(t => t.key === themeKey.value))
  themeKey.value = 'paper'
if (!Number.isFinite(Number(fontSize.value)))
  fontSize.value = 18
fontSize.value = Math.min(32, Math.max(12, Number(fontSize.value)))
if (!Number.isFinite(Number(lineHeight.value)))
  lineHeight.value = 1.8
lineHeight.value = Math.min(2.6, Math.max(1.3, Number(lineHeight.value)))
if (fontFamily.value !== 'serif' && fontFamily.value !== 'sans')
  fontFamily.value = 'serif'
if (flow.value !== 'paginated' && flow.value !== 'scrolled')
  flow.value = 'paginated'
if (pdfFit.value !== 'width' && pdfFit.value !== 'page')
  pdfFit.value = 'width'
if (!Number.isFinite(Number(pdfZoom.value)))
  pdfZoom.value = 1
pdfZoom.value = Math.min(3, Math.max(0.4, Number(pdfZoom.value)))

const currentTheme = computed(() => themes.find(t => t.key === themeKey.value) ?? themes[0]!)
// 竖排（vertical-rl）与 page-progression-direction=rtl 的书籍都按从右往左翻页
const readerRtl = computed(() => engine.value === 'foliate' && foliateRtl.value)

const tocVisible = ref(false)
const settingsVisible = ref(false)
const tocItems = ref<FlatTocItem[]>([])
const chapterLabel = ref('')
const progress = ref(0)
const progressPercent = computed(() => clampProgress(progress.value))
const progressStyle = computed(() => ({ '--range-progress': `${progressPercent.value}%` }))
const resumeNotice = ref(false)

const pdfNumPages = ref(0)
const pdfPage = ref(1)
const pdfPageLoading = ref(false)

const txtContent = ref('')
const txtStyle = computed(() => ({
  fontSize: `${fontSize.value}px`,
  lineHeight: String(lineHeight.value),
  fontFamily: fontFamily.value === 'sans'
    ? '"DM Sans", "PingFang SC", "Microsoft YaHei", sans-serif'
    : '"Noto Serif SC", "Songti SC", "STSong", Georgia, serif',
}))

let engineToken = 0
let foliateView: FoliateViewEl | null = null
let foliateOpened = false
let foliateCurrentCfi = ''
let foliateCurrentDoc: Document | null = null
let foliateLastIndex = -1
let foliateTurnDir: 'next' | 'prev' | null = null
let foliateTurnTimer: ReturnType<typeof setTimeout> | undefined
let pdfjsLib: typeof import('pdfjs-dist') | null = null
let pdfDoc: any = null
let pdfLoadingTask: any = null
let pdfRenderTask: any = null
let pdfRenderToken = 0
let pdfHasRendered = false
let pdfTurnDir = 0
let pdfSliderTimer: ReturnType<typeof setTimeout> | undefined
let txtProgrammatic = false
let progressTimer: ReturnType<typeof setTimeout> | undefined
let resumeTimer: ReturnType<typeof setTimeout> | undefined
let lastSavedProgress = -1
let lastSavedLocation = ''
let resizeTimer: ReturnType<typeof setTimeout> | undefined
let pdfResizeObserver: ResizeObserver | null = null
let lastPdfContainerSize = ''
let exitingReader = false

function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  catch {
    return false
  }
}

function engineOf(bookData?: Partial<Book> | null): Engine {
  if (!bookData)
    return ''
  const format = (bookData.format || bookFormatOf(bookData.file_name)).toLowerCase()
  if (format === 'pdf')
    return 'pdf'
  if (format === 'txt')
    return 'txt'
  if (['epub', 'mobi', 'azw3', 'azw', 'fb2', 'fbz', 'cbz'].includes(format))
    return 'foliate'
  return 'unsupported'
}

function currentLocation(): string {
  if (engine.value === 'pdf')
    return String(pdfPage.value)
  if (engine.value === 'txt')
    return String(Math.round(progressPercent.value * 10) / 10)
  return foliateCurrentCfi || book.value?.location || ''
}

function progressPayload() {
  return {
    progress: Math.round(progressPercent.value * 10) / 10,
    location: currentLocation(),
  }
}

async function saveProgress(keepalive = false) {
  const id = bookId.value
  if (!id || !book.value || loading.value || !book.value.id)
    return
  const payload = progressPayload()
  if (payload.progress === lastSavedProgress && payload.location === lastSavedLocation)
    return
  lastSavedProgress = payload.progress
  lastSavedLocation = payload.location
  try {
    if (keepalive) {
      await fetch(bookProgressUrl(id), {
        method: 'PATCH',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
    }
    else {
      await bookApi.updateProgress(id, payload)
    }
  }
  catch {
    lastSavedProgress = -1
    lastSavedLocation = ''
  }
}

function scheduleProgressSave() {
  clearTimeout(progressTimer)
  progressTimer = setTimeout(() => void saveProgress(false), 800)
}

async function flushProgress() {
  clearTimeout(progressTimer)
  await saveProgress(true)
}

function showResumeNotice() {
  resumeNotice.value = true
  clearTimeout(resumeTimer)
  resumeTimer = setTimeout(() => {
    resumeNotice.value = false
  }, 6000)
}

function tocLabelText(label: any): string {
  if (!label)
    return ''
  if (typeof label === 'string')
    return label.trim()
  if (typeof label === 'object') {
    const values = Object.values(label).filter(Boolean)
    return String(values[0] ?? '').trim()
  }
  return String(label)
}

// --- Foliate (EPUB / MOBI / AZW3 / FB2 / CBZ) ---

function fontFamilyCss() {
  return fontFamily.value === 'sans'
    ? '"DM Sans", "PingFang SC", "Microsoft YaHei", sans-serif'
    : '"Noto Serif SC", "Songti SC", "STSong", Georgia, serif'
}

function foliateCss() {
  const t = currentTheme.value
  return `
    @namespace epub "http://www.idpf.org/2007/ops";
    html {
      --theme-bg-color: ${t.bg};
      background-color: ${t.bg} !important;
      color: ${t.fg} !important;
      font-size: ${fontSize.value}px !important;
    }
    body {
      background-color: transparent !important;
      color: ${t.fg} !important;
      font-size: ${fontSize.value}px !important;
      font-family: ${fontFamilyCss()} !important;
    }
    body p, body li, body blockquote, body dd, body dt,
    body td, body th, body div, body span, body strong, body em {
      font-size: 1em !important;
      color: ${t.fg} !important;
    }
    body h1, body h2, body h3, body h4, body h5, body h6 {
      color: ${t.fg} !important;
    }
    body h1 { font-size: 1.8em !important; }
    body h2 { font-size: 1.55em !important; }
    body h3 { font-size: 1.3em !important; }
    body h4 { font-size: 1.15em !important; }
    body h5, body h6 { font-size: 1em !important; }
    body small { font-size: 0.85em !important; }
    body sub, body sup { font-size: 0.75em !important; }
    body code, body pre { font-size: 0.9em !important; }
    p, li, blockquote, dd {
      line-height: ${lineHeight.value} !important;
      text-align: justify;
      -webkit-hyphens: auto;
      hyphens: auto;
      widows: 2;
    }
    [align="left"] { text-align: left !important; }
    [align="right"] { text-align: right !important; }
    [align="center"] { text-align: center !important; }
    [align="justify"] { text-align: justify !important; }
    a, a:visited { color: ${t.accent} !important; }
    img, svg, image { max-width: 100% !important; height: auto !important; }
    pre { white-space: pre-wrap !important; }
  `
}

function applyFoliateStyle(render = false) {
  if (!foliateView?.renderer)
    return
  try {
    foliateView.renderer.setStyles?.(foliateCss())
    if (render)
      foliateView.renderer.render?.()
  }
  catch (e) {
    console.warn('apply foliate style failed', e)
  }
}

function foliateWritingMode(): string {
  try {
    const doc = foliateCurrentDoc
    if (!doc)
      return ''
    for (const el of [doc.body, doc.documentElement]) {
      if (!el)
        continue
      const style = doc.defaultView?.getComputedStyle(el)
      const mode = style?.writingMode ?? style?.getPropertyValue('writing-mode') ?? ''
      if (mode)
        return mode
    }
  }
  catch {}
  return ''
}

function foliateIsVertical() {
  return foliateWritingMode().startsWith('vertical')
}

function foliateIsRtl() {
  if (foliateView?.book?.dir === 'rtl')
    return true
  // vertical-rl 本身即从右往左排版，即使 OPF 未声明 page-progression-direction 也按 RTL 处理
  if (foliateWritingMode() === 'vertical-rl')
    return true
  try {
    const doc = foliateCurrentDoc
    if (!doc)
      return false
    const style = doc.defaultView?.getComputedStyle(doc.body)
    return doc.documentElement.dir === 'rtl' || doc.body.dir === 'rtl' || style?.direction === 'rtl'
  }
  catch {
    return false
  }
}

function refreshFoliateDirection() {
  foliateRtl.value = foliateIsRtl()
}

function syncFoliateBounds() {
  const renderer = foliateView?.renderer
  if (!renderer)
    return
  if (typeof renderer.atStart === 'boolean' && typeof renderer.atEnd === 'boolean') {
    foliateHasBounds.value = true
    foliateAtStart.value = renderer.atStart
    foliateAtEnd.value = renderer.atEnd
  }
  else {
    foliateHasBounds.value = false
  }
}

function markFoliateTurn(dir: 'next' | 'prev') {
  foliateTurnDir = dir
  clearTimeout(foliateTurnTimer)
  foliateTurnTimer = setTimeout(() => {
    foliateTurnDir = null
  }, 1000)
}

// 跨章节时 foliate 不会自动做过渡，这里补一个贴合书写方向的轻量滑入
function animateFoliateSectionTurn(dir: 'next' | 'prev') {
  const view = foliateView
  if (!view || flow.value !== 'paginated' || prefersReducedMotion() || typeof view.animate !== 'function')
    return
  const vertical = foliateIsVertical()
  const rtl = foliateIsRtl()
  let offset: string
  if (vertical) {
    // 竖排（日文竖版）沿纵向翻页：下一页从下方滑入，上一页从上方滑入
    offset = dir === 'next' ? 'translateY(36px)' : 'translateY(-36px)'
  }
  else {
    const forward = dir === 'next'
    const positive = rtl ? !forward : forward
    offset = positive ? 'translateX(36px)' : 'translateX(-36px)'
  }
  view.animate(
    [
      { transform: offset, opacity: 0.35 },
      { transform: 'translate(0, 0)', opacity: 1 },
    ],
    { duration: 220, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)' },
  )
}

function onFoliateRelocate(detail: any, token: number) {
  if (token !== engineToken)
    return
  const sectionIndex = typeof detail?.index === 'number'
    ? detail.index
    : typeof detail?.section?.current === 'number'
      ? detail.section.current
      : null
  if (sectionIndex != null) {
    if (foliateLastIndex >= 0 && sectionIndex !== foliateLastIndex && foliateTurnDir) {
      const dir = foliateTurnDir
      foliateTurnDir = null
      clearTimeout(foliateTurnTimer)
      animateFoliateSectionTurn(dir)
    }
    foliateLastIndex = sectionIndex
  }
  let frac = typeof detail?.fraction === 'number' ? detail.fraction : Number.NaN
  if (!Number.isFinite(frac) && detail?.section?.total > 0) {
    frac = (detail.section.current + (typeof detail.progress === 'number' ? detail.progress : 0)) / detail.section.total
  }
  if (Number.isFinite(frac))
    progress.value = clampProgress(Math.round(frac * 1000) / 10)
  if (detail?.cfi)
    foliateCurrentCfi = String(detail.cfi)
  const tocLabel = tocLabelText(detail?.tocItem?.label)
  if (tocLabel) {
    chapterLabel.value = tocLabel
  }
  else if (detail?.section?.total) {
    chapterLabel.value = `${detail.section.current + 1} / ${detail.section.total}`
  }
  syncFoliateBounds()
  scheduleProgressSave()
}

function onFoliateLoad(detail: any, token: number) {
  if (token !== engineToken)
    return
  applyFoliateStyle(false)
  const doc = detail?.doc as Document | undefined
  if (doc) {
    foliateCurrentDoc = doc
    refreshFoliateDirection()
    doc.addEventListener('keydown', onKeyDown as EventListener)
  }
}

async function initFoliate(bookData: Book, token: number) {
  await import('foliate-js/view.js')
  if (token !== engineToken)
    return
  const container = foliateContainer.value
  if (!container)
    throw new Error('阅读区域未初始化')
  const view = document.createElement('foliate-view') as unknown as FoliateViewEl
  view.style.display = 'block'
  view.style.width = '100%'
  view.style.height = '100%'
  view.style.color = currentTheme.value.fg
  container.replaceChildren(view)
  foliateView = view
  foliateOpened = false
  foliateCurrentCfi = ''
  foliateCurrentDoc = null
  foliateLastIndex = -1
  foliateTurnDir = null
  foliateRtl.value = false
  foliateHasBounds.value = false
  foliateAtStart.value = true
  foliateAtEnd.value = false
  clearTimeout(foliateTurnTimer)

  view.addEventListener('relocate', (event: any) => onFoliateRelocate(event.detail, token))
  view.addEventListener('load', (event: any) => onFoliateLoad(event.detail, token))

  const res = await fetch(bookFileUrl(bookData.id))
  if (!res.ok)
    throw new Error(`文件加载失败（${res.status}）`)
  const blob = await res.blob()
  if (token !== engineToken)
    return
  const fileName = bookData.file_name || `book.${bookData.format || 'epub'}`
  const file = new File([blob], fileName, { type: blob.type || 'application/octet-stream' })
  await view.open(file)
  if (token !== engineToken)
    return
  foliateOpened = true
  refreshFoliateDirection()
  tocItems.value = flattenToc(view.book?.toc)

  applyFoliateStyle(false)
  // 开启 foliate 内置翻页过渡：横向书横向滑动，竖排（日文竖版）沿纵向滑动
  view.renderer?.setAttribute('animated', '')
  // 放宽 foliate 默认 720px 的栏宽上限，减少大屏左右两侧留白
  view.renderer?.setAttribute('max-inline-size', '1200px')
  view.renderer?.setAttribute('flow', flow.value)

  const savedLocation = (bookData.location ?? '').trim()
  let restored = false
  if (savedLocation) {
    try {
      await view.goTo(savedLocation)
      restored = true
    }
    catch {}
  }
  if (!restored && bookData.progress > 0) {
    try {
      await view.goToFraction(clampProgress(bookData.progress) / 100)
      restored = true
    }
    catch {}
  }
  if (!restored) {
    try {
      await view.goTo(0)
    }
    catch {
      await view.next()
    }
  }
  if (token !== engineToken)
    return
  if (bookData.progress > 0 || savedLocation)
    showResumeNotice()
}

async function foliateGoToFraction(value: number) {
  if (!foliateView || !foliateOpened)
    return
  try {
    await foliateView.goToFraction(clampProgress(value))
  }
  catch {}
}

// --- PDF (pdf.js) ---

function createPdfPageGhost(canvas: HTMLCanvasElement): HTMLCanvasElement | null {
  const parent = canvas.parentElement
  if (!parent || canvas.width <= 0 || canvas.height <= 0)
    return null
  const ghost = document.createElement('canvas')
  ghost.className = 'pdf-page-ghost'
  ghost.width = canvas.width
  ghost.height = canvas.height
  const ghostCtx = ghost.getContext('2d')
  if (!ghostCtx)
    return null
  ghostCtx.drawImage(canvas, 0, 0)
  Object.assign(ghost.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    width: canvas.style.width || `${canvas.width}px`,
    height: canvas.style.height || `${canvas.height}px`,
    maxWidth: 'none',
    backgroundColor: '#fff',
    pointerEvents: 'none',
    zIndex: '1',
    willChange: 'transform, opacity',
  })
  parent.appendChild(ghost)
  return ghost
}

function animatePdfPageTurn(canvas: HTMLCanvasElement, ghost: HTMLCanvasElement, dir: number): boolean {
  if (typeof canvas.animate !== 'function' || typeof ghost.animate !== 'function')
    return false
  const duration = 240
  const distance = 28
  const easing = 'cubic-bezier(0.22, 0.61, 0.36, 1)'
  const ghostOut = dir > 0 ? `translateX(-${distance}px)` : `translateX(${distance}px)`
  const canvasIn = dir > 0 ? `translateX(${distance}px)` : `translateX(-${distance}px)`
  ghost.animate(
    [
      { transform: 'translateX(0)', opacity: 1 },
      { transform: ghostOut, opacity: 0 },
    ],
    { duration, easing, fill: 'forwards' },
  )
  canvas.animate(
    [
      { transform: canvasIn, opacity: 0.4 },
      { transform: 'translateX(0)', opacity: 1 },
    ],
    { duration, easing },
  )
  setTimeout(() => ghost.remove(), duration + 80)
  return true
}

async function renderPDFPage() {
  const doc = pdfDoc
  const canvas = pdfCanvas.value
  const container = pdfContainer.value
  if (!doc || !canvas || !container)
    return
  const pageNum = Math.min(pdfNumPages.value, Math.max(1, pdfPage.value))
  const containerWidth = container.clientWidth
  const containerHeight = container.clientHeight
  if (containerWidth <= 0 || containerHeight <= 0)
    return
  const turnDir = pdfTurnDir
  pdfTurnDir = 0
  const shouldAnimate = turnDir !== 0 && pdfHasRendered && !prefersReducedMotion()
  const token = ++pdfRenderToken
  pdfPageLoading.value = true
  let ghost: HTMLCanvasElement | null = null
  let ghostAnimated = false
  try {
    if (pdfRenderTask) {
      try {
        pdfRenderTask.cancel()
      }
      catch {}
      pdfRenderTask = null
    }
    const page = await doc.getPage(pageNum)
    if (token !== pdfRenderToken)
      return
    const baseViewport = page.getViewport({ scale: 1 })
    // 容器 p-4 内边距（左右 / 上下各 16px）
    const availW = Math.max(1, containerWidth - 32)
    const availH = Math.max(1, containerHeight - 32)
    let scale: number
    if (pdfFit.value === 'page') {
      // 适应整页：始终完整显示整页，不受手动缩放值影响
      scale = Math.min(availW / baseViewport.width, availH / baseViewport.height)
    }
    else {
      scale = availW / baseViewport.width
      scale *= Math.max(0.4, Math.min(3, Number(pdfZoom.value) || 1))
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const viewport = page.getViewport({ scale: scale * dpr })
    // 在覆盖画布前先保留旧页面，用于过渡期间遮挡与滑出
    if (shouldAnimate)
      ghost = createPdfPageGhost(canvas)
    canvas.width = Math.max(1, Math.floor(viewport.width))
    canvas.height = Math.max(1, Math.floor(viewport.height))
    canvas.style.width = `${Math.floor(viewport.width / dpr)}px`
    canvas.style.height = `${Math.floor(viewport.height / dpr)}px`
    canvas.style.maxWidth = 'none'
    const ctx = canvas.getContext('2d')
    if (!ctx)
      return
    const task = page.render({ canvas, viewport })
    pdfRenderTask = task
    await task.promise
    if (token !== pdfRenderToken)
      return
    pdfRenderTask = null
    pdfHasRendered = true
    if (ghost && shouldAnimate)
      ghostAnimated = animatePdfPageTurn(canvas, ghost, turnDir)
  }
  catch (e: any) {
    if (e?.name !== 'RenderingCancelledException')
      console.warn('pdf render failed', e)
  }
  finally {
    if (ghost && !ghostAnimated)
      ghost.remove()
    if (token === pdfRenderToken)
      pdfPageLoading.value = false
  }
}

function schedulePdfRender() {
  clearTimeout(pdfSliderTimer)
  pdfSliderTimer = setTimeout(() => void renderPDFPage(), 120)
}

async function initPDF(bookData: Book, token: number) {
  if (!pdfjsLib) {
    pdfjsLib = await import('pdfjs-dist')
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
  }
  if (token !== engineToken)
    return
  const res = await fetch(bookFileUrl(bookData.id))
  if (!res.ok)
    throw new Error(`文件加载失败（${res.status}）`)
  const buffer = await res.arrayBuffer()
  if (token !== engineToken)
    return
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    wasmUrl: '/pdfjs/wasm/',
  })
  pdfLoadingTask = loadingTask
  const doc = await loadingTask.promise
  if (token !== engineToken) {
    try {
      await loadingTask.destroy()
    }
    catch {}
    return
  }
  pdfDoc = doc
  pdfNumPages.value = doc.numPages
  const savedPage = Math.trunc(Number(bookData.location))
  const startPage = Number.isFinite(savedPage) && savedPage >= 1
    ? savedPage
    : pdfPageFromProgress(bookData.progress, doc.numPages)
  pdfPage.value = Math.min(doc.numPages, Math.max(1, startPage))
  progress.value = pdfProgressFromPage(pdfPage.value, doc.numPages)
  chapterLabel.value = `第 ${pdfPage.value} / ${doc.numPages} 页`
  tocItems.value = Array.from({ length: doc.numPages }, (_, i) => ({
    label: `第 ${i + 1} 页`,
    href: String(i + 1),
    depth: 0,
  }))
  await nextTick()
  if (token !== engineToken)
    return
  await renderPDFPage()
  if (bookData.progress > 0 || savedPage >= 1)
    showResumeNotice()
}

function pdfGoToPage(page: number) {
  if (!pdfDoc || !pdfNumPages.value)
    return
  const target = Math.min(pdfNumPages.value, Math.max(1, Math.round(page)))
  if (target === pdfPage.value)
    return
  pdfTurnDir = target > pdfPage.value ? 1 : -1
  pdfPage.value = target
  progress.value = pdfProgressFromPage(target, pdfNumPages.value)
  chapterLabel.value = `第 ${target} / ${pdfNumPages.value} 页`
  void renderPDFPage()
  scheduleProgressSave()
}

// --- TXT ---

function decodeText(bytes: Uint8Array): string {
  if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF)
    return new TextDecoder('utf-8').decode(bytes.subarray(3))
  if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE)
    return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF)
    return new TextDecoder('utf-16be').decode(bytes.subarray(2))
  const utf8 = new TextDecoder('utf-8').decode(bytes)
  const badCount = utf8.match(/\uFFFD/g)?.length ?? 0
  if (badCount > 0 && badCount > utf8.length * 0.005) {
    try {
      return new TextDecoder('gb18030').decode(bytes)
    }
    catch {}
  }
  return utf8
}

function scrollTxtToProgress(value: number) {
  const el = txtScrollRef.value
  if (!el)
    return
  txtProgrammatic = true
  const max = el.scrollHeight - el.clientHeight
  el.scrollTop = max > 0 ? (clampProgress(value) / 100) * max : 0
  txtProgrammatic = false
}

function onTxtScroll() {
  if (engine.value !== 'txt' || txtProgrammatic)
    return
  const el = txtScrollRef.value
  if (!el)
    return
  const max = el.scrollHeight - el.clientHeight
  progress.value = max > 0 ? clampProgress((el.scrollTop / max) * 100) : 100
  scheduleProgressSave()
}

function scrollTxtBy(direction: number) {
  const el = txtScrollRef.value
  if (!el)
    return
  el.scrollBy({ top: el.clientHeight * 0.85 * direction, behavior: 'smooth' })
}

async function initTXT(bookData: Book, token: number) {
  const res = await fetch(bookFileUrl(bookData.id))
  if (!res.ok)
    throw new Error(`文件加载失败（${res.status}）`)
  const buffer = await res.arrayBuffer()
  if (token !== engineToken)
    return
  txtContent.value = decodeText(new Uint8Array(buffer))
  tocItems.value = []
  chapterLabel.value = '纯文本'
  await nextTick()
  if (token !== engineToken)
    return
  scrollTxtToProgress(bookData.progress)
  if (bookData.progress > 0)
    showResumeNotice()
}

// --- 通用加载与导航 ---

function disposeEngines() {
  engineToken++
  disconnectPdfResizeObserver()
  if (foliateView) {
    try {
      foliateView.close()
    }
    catch {}
    foliateView.remove()
    foliateView = null
  }
  foliateOpened = false
  foliateCurrentCfi = ''
  foliateCurrentDoc = null
  foliateLastIndex = -1
  foliateTurnDir = null
  foliateRtl.value = false
  foliateHasBounds.value = false
  foliateAtStart.value = true
  foliateAtEnd.value = false
  clearTimeout(foliateTurnTimer)
  if (pdfRenderTask) {
    try {
      pdfRenderTask.cancel()
    }
    catch {}
    pdfRenderTask = null
  }
  if (pdfLoadingTask) {
    try {
      pdfLoadingTask.destroy()
    }
    catch {}
    pdfLoadingTask = null
  }
  if (pdfDoc) {
    try {
      pdfDoc.destroy()
    }
    catch {}
    pdfDoc = null
  }
  clearTimeout(pdfSliderTimer)
  pdfNumPages.value = 0
  pdfPage.value = 1
  pdfPageLoading.value = false
  pdfHasRendered = false
  pdfTurnDir = 0
  pdfContainer.value?.querySelectorAll('.pdf-page-ghost').forEach(el => el.remove())
  txtContent.value = ''
  tocItems.value = []
  chapterLabel.value = ''
  if (foliateContainer.value)
    foliateContainer.value.replaceChildren()
}

async function loadBook() {
  loading.value = true
  error.value = ''
  resumeNotice.value = false
  disposeEngines()
  const token = ++engineToken
  try {
    const res = await bookApi.get(bookId.value)
    const data = res.data
    if (!data)
      throw new Error('书籍不存在')
    book.value = data
    progress.value = clampProgress(data.progress ?? 0)
    lastSavedProgress = Math.round(clampProgress(data.progress ?? 0) * 10) / 10
    lastSavedLocation = data.location || ''
    const eng = engineOf(data)
    engine.value = eng
    if (eng === 'unsupported') {
      error.value = `暂不支持在线阅读 ${bookFormatLabel(data.format)} 格式，请下载后使用本地阅读器打开`
      return
    }
    await nextTick()
    if (eng === 'pdf')
      await initPDF(data, token)
    else if (eng === 'txt')
      await initTXT(data, token)
    else
      await initFoliate(data, token)
  }
  catch (e) {
    console.error(e)
    if (token === engineToken)
      error.value = '书籍加载失败，请稍后重试'
  }
  finally {
    if (token === engineToken)
      loading.value = false
  }
}

async function exitReader() {
  if (exitingReader)
    return
  exitingReader = true
  try {
    // 等待进度保存完成，避免返回后队列读到的仍是旧进度
    await flushProgress()
    await router.push(getBooksReturnPath())
  }
  finally {
    exitingReader = false
  }
}

function restartFromBeginning() {
  resumeNotice.value = false
  progress.value = 0
  if (engine.value === 'foliate' && foliateView) {
    foliateCurrentCfi = ''
    void foliateView.goToFraction(0)
    scheduleProgressSave()
  }
  else if (engine.value === 'pdf') {
    pdfGoToPage(1)
  }
  else if (engine.value === 'txt') {
    scrollTxtToProgress(0)
    scheduleProgressSave()
  }
}

function goPrev() {
  if (engine.value === 'pdf') {
    pdfGoToPage(pdfPage.value - 1)
    return
  }
  if (engine.value === 'txt') {
    scrollTxtBy(-1)
    return
  }
  if (engine.value === 'foliate' && foliateView) {
    markFoliateTurn('prev')
    void foliateView.prev()
  }
}

function goNext() {
  if (engine.value === 'pdf') {
    pdfGoToPage(pdfPage.value + 1)
    return
  }
  if (engine.value === 'txt') {
    scrollTxtBy(1)
    return
  }
  if (engine.value === 'foliate' && foliateView) {
    markFoliateTurn('next')
    void foliateView.next()
  }
}

// 左右方向按版面空间方向导航：RTL 书籍（含竖排）向左为下一页
function goSpatial(side: 'left' | 'right') {
  if (engine.value === 'foliate' && foliateView) {
    const rtl = foliateIsRtl()
    const forward = side === 'left' ? rtl : !rtl
    if (forward)
      goNext()
    else
      goPrev()
    return
  }
  if (side === 'left')
    goPrev()
  else
    goNext()
}

function goToEdge(end: boolean) {
  if (engine.value === 'pdf') {
    pdfGoToPage(end ? pdfNumPages.value : 1)
  }
  else if (engine.value === 'txt') {
    scrollTxtToProgress(end ? 100 : 0)
    scheduleProgressSave()
  }
  else if (engine.value === 'foliate' && foliateView) {
    void foliateView.goToFraction(end ? 1 : 0)
  }
}

function canPrev() {
  if (engine.value === 'pdf')
    return pdfPage.value > 1
  if (engine.value === 'txt')
    return progressPercent.value > 0.5
  if (engine.value === 'foliate' && foliateHasBounds.value)
    return !foliateAtStart.value
  return progressPercent.value > 0.5
}

function canNext() {
  if (engine.value === 'pdf')
    return pdfPage.value < pdfNumPages.value
  if (engine.value === 'txt')
    return progressPercent.value < 99.5
  if (engine.value === 'foliate' && foliateHasBounds.value)
    return !foliateAtEnd.value
  return progressPercent.value < 99.5
}

function onSliderInput(event: Event) {
  const value = clampProgress(Number((event.target as HTMLInputElement).value))
  progress.value = value
  if (engine.value === 'txt') {
    scrollTxtToProgress(value)
  }
  else if (engine.value === 'pdf') {
    const target = pdfPageFromProgress(value, pdfNumPages.value)
    pdfPage.value = target
    chapterLabel.value = `第 ${target} / ${pdfNumPages.value} 页`
    schedulePdfRender()
    scheduleProgressSave()
  }
}

function onSliderChange(event: Event) {
  const value = clampProgress(Number((event.target as HTMLInputElement).value))
  progress.value = value
  if (engine.value === 'foliate') {
    void foliateGoToFraction(value / 100)
  }
  else if (engine.value === 'pdf') {
    clearTimeout(pdfSliderTimer)
    pdfPage.value = pdfPageFromProgress(value, pdfNumPages.value)
    progress.value = pdfProgressFromPage(pdfPage.value, pdfNumPages.value)
    chapterLabel.value = `第 ${pdfPage.value} / ${pdfNumPages.value} 页`
    void renderPDFPage()
    scheduleProgressSave()
  }
  else if (engine.value === 'txt') {
    scrollTxtToProgress(value)
    scheduleProgressSave()
  }
}

function onTocClick(item: FlatTocItem) {
  tocVisible.value = false
  if (engine.value === 'pdf') {
    pdfGoToPage(Number(item.href))
    return
  }
  if (engine.value === 'foliate' && foliateView && item.href) {
    try {
      foliateView.goTo(item.href).catch(() => {})
    }
    catch {}
  }
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement)
      await document.exitFullscreen()
    else
      await rootRef.value?.requestFullscreen()
  }
  catch {}
}

function downloadBook() {
  if (book.value)
    window.open(bookDownloadUrl(book.value.id), '_blank')
}

function changeFontSize(delta: number) {
  fontSize.value = Math.min(32, Math.max(12, Number(fontSize.value) + delta))
}

function changePdfZoom(delta: number) {
  pdfZoom.value = Math.min(3, Math.max(0.4, Math.round((Number(pdfZoom.value) + delta) * 10) / 10))
}

function resetReaderSettings() {
  themeKey.value = 'paper'
  fontSize.value = 18
  lineHeight.value = 1.8
  fontFamily.value = 'serif'
  flow.value = 'paginated'
  pdfFit.value = 'width'
  pdfZoom.value = 1
}

function onWindowResize() {
  if (engine.value !== 'pdf')
    return
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => void renderPDFPage(), 150)
}

function disconnectPdfResizeObserver() {
  pdfResizeObserver?.disconnect()
  pdfResizeObserver = null
  lastPdfContainerSize = ''
}

function setupPdfResizeObserver() {
  disconnectPdfResizeObserver()
  const el = pdfContainer.value
  if (!el || typeof ResizeObserver === 'undefined')
    return
  lastPdfContainerSize = `${el.clientWidth}x${el.clientHeight}`
  pdfResizeObserver = new ResizeObserver(() => {
    if (engine.value !== 'pdf')
      return
    const size = `${el.clientWidth}x${el.clientHeight}`
    if (size === lastPdfContainerSize)
      return
    lastPdfContainerSize = size
    schedulePdfRender()
  })
  pdfResizeObserver.observe(el)
}

function onKeyDown(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  const tag = target?.tagName?.toLowerCase()
  const isFormControl = tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable
  if (event.key === 'Escape') {
    if (tocVisible.value) {
      tocVisible.value = false
      return
    }
    if (settingsVisible.value) {
      settingsVisible.value = false
      return
    }
    if (document.fullscreenElement) {
      void toggleFullscreen()
      return
    }
    void exitReader()
    return
  }
  if (isFormControl && !['Escape'].includes(event.key))
    return
  if (loading.value || error.value)
    return

  if (event.key === 'f' || event.key === 'F') {
    event.preventDefault()
    void toggleFullscreen()
    return
  }
  if (event.key === 't' || event.key === 'T') {
    if (engine.value === 'foliate' || engine.value === 'pdf') {
      event.preventDefault()
      tocVisible.value = !tocVisible.value
    }
    return
  }

  switch (event.key) {
    case 'ArrowLeft':
      event.preventDefault()
      goSpatial('left')
      break
    case 'ArrowRight':
      event.preventDefault()
      goSpatial('right')
      break
    case 'PageUp':
      event.preventDefault()
      goPrev()
      break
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
    case 'ArrowUp':
      if (engine.value !== 'foliate')
        return
      event.preventDefault()
      goPrev()
      break
    case 'ArrowDown':
      if (engine.value !== 'foliate')
        return
      event.preventDefault()
      goNext()
      break
    case 'Home':
      event.preventDefault()
      goToEdge(false)
      break
    case 'End':
      event.preventDefault()
      goToEdge(true)
      break
  }
}

// --- 设置变更 ---
watch([themeKey, fontSize, lineHeight, fontFamily], () => {
  if (engine.value === 'foliate') {
    applyFoliateStyle(true)
  }
  else if (engine.value === 'txt') {
    const p = progressPercent.value
    nextTick(() => scrollTxtToProgress(p))
  }
})

watch(flow, (value) => {
  if (engine.value === 'foliate' && foliateView?.renderer)
    foliateView.renderer.setAttribute('flow', value)
})

watch(pdfContainer, () => {
  setupPdfResizeObserver()
})

watch([pdfFit, pdfZoom], () => {
  if (engine.value !== 'pdf')
    return
  if (pdfFit.value === 'page') {
    const el = pdfContainer.value
    if (el) {
      el.scrollTop = 0
      el.scrollLeft = 0
    }
  }
  clearTimeout(pdfSliderTimer)
  void renderPDFPage()
})

watch(progressPercent, () => {
  if (engine.value === 'pdf')
    chapterLabel.value = `第 ${pdfPage.value} / ${pdfNumPages.value} 页`
})

useEventListener(window, 'keydown', onKeyDown)
useEventListener(window, 'beforeunload', () => {
  void flushProgress()
})
useEventListener(window, 'resize', onWindowResize)
useEventListener(document, 'fullscreenchange', () => {
  isFullscreen.value = !!document.fullscreenElement
})

useHead({
  title: () => book.value ? `${bookDisplayName(book.value)} · 阅读` : '书籍阅读',
})

onMounted(() => {
  rootRef.value?.focus({ preventScroll: true })
  void loadBook()
})

onBeforeUnmount(() => {
  void flushProgress()
  clearTimeout(foliateTurnTimer)
  clearTimeout(progressTimer)
  clearTimeout(resumeTimer)
  clearTimeout(resizeTimer)
  disposeEngines()
})
</script>

<template>
  <div
    ref="rootRef"
    tabindex="-1"
    class="book-reader fixed inset-0 z-[500] h-full w-full flex flex-col overflow-hidden outline-none"
    :style="{
      'backgroundColor': currentTheme.bg,
      'color': currentTheme.fg,
      '--reader-fg': currentTheme.fg,
      '--reader-bg': currentTheme.bg,
      '--reader-muted': currentTheme.muted,
      '--reader-border': currentTheme.border,
      '--reader-accent': currentTheme.accent,
    }"
  >
    <!-- 加载中 -->
    <div
      v-if="loading"
      class="absolute inset-0 z-[60] flex flex-col items-center justify-center gap-4"
      :style="{ backgroundColor: currentTheme.bg }"
    >
      <span class="reader-spinner h-10 w-10" />
      <p class="text-sm" :style="{ color: currentTheme.muted }">
        正在加载书籍…
      </p>
    </div>

    <!-- 错误 / 不支持 -->
    <div
      v-else-if="error || !book"
      class="absolute inset-0 z-[60] flex flex-col items-center justify-center gap-4 px-6 text-center"
      :style="{ backgroundColor: currentTheme.bg }"
    >
      <div
        class="h-16 w-16 flex items-center justify-center rounded-2xl"
        :style="{ backgroundColor: currentTheme.border }"
      >
        <el-icon :size="30">
          <Reading />
        </el-icon>
      </div>
      <p class="max-w-md text-sm" :style="{ color: currentTheme.muted }">
        {{ error || '书籍不存在或加载失败' }}
      </p>
      <div class="flex flex-wrap items-center justify-center gap-2">
        <el-button @click="exitReader">
          返回书库
        </el-button>
        <el-button v-if="book" :icon="Download" @click="downloadBook">
          下载原文件
        </el-button>
        <el-button type="primary" @click="loadBook">
          重试
        </el-button>
      </div>
    </div>

    <!-- 顶栏 -->
    <header
      class="reader-bar relative z-20 h-12 flex shrink-0 items-center gap-2 border-b px-2 sm:px-4"
      :style="{ backgroundColor: currentTheme.bg, borderColor: currentTheme.border }"
    >
      <button type="button" class="reader-btn" title="返回书库" aria-label="返回书库" @click="exitReader">
        <el-icon :size="18">
          <ArrowLeft />
        </el-icon>
      </button>

      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-semibold">
          {{ bookDisplayName(book) }}
        </p>
        <p class="truncate text-[11px]" :style="{ color: currentTheme.muted }">
          {{ bookAuthorLabel(book) }}
          <template v-if="chapterLabel">
            · {{ chapterLabel }}
          </template>
        </p>
      </div>

      <div class="flex shrink-0 items-center gap-0.5">
        <div v-if="engine === 'foliate' || engine === 'txt'" class="hidden items-center gap-0.5 sm:flex">
          <button
            type="button"
            class="reader-btn reader-btn-text"
            title="减小字号"
            aria-label="减小字号"
            :disabled="fontSize <= 12"
            @click="changeFontSize(-1)"
          >
            A-
          </button>
          <button
            type="button"
            class="reader-btn reader-btn-text"
            title="增大字号"
            aria-label="增大字号"
            :disabled="fontSize >= 32"
            @click="changeFontSize(1)"
          >
            A+
          </button>
        </div>
        <button
          v-if="engine === 'foliate' || engine === 'pdf'"
          type="button"
          class="reader-btn"
          title="目录 (T)"
          aria-label="目录"
          @click="tocVisible = true"
        >
          <el-icon :size="17">
            <List />
          </el-icon>
        </button>
        <button
          type="button"
          class="reader-btn"
          title="阅读设置"
          aria-label="阅读设置"
          @click="settingsVisible = true"
        >
          <el-icon :size="17">
            <Setting />
          </el-icon>
        </button>
        <button
          type="button"
          class="reader-btn"
          :title="isFullscreen ? '退出全屏 (F)' : '全屏 (F)'"
          aria-label="切换全屏"
          @click="toggleFullscreen"
        >
          <el-icon :size="17">
            <FullScreen />
          </el-icon>
        </button>
        <button
          type="button"
          class="reader-btn"
          title="下载原文件"
          aria-label="下载原文件"
          @click="downloadBook"
        >
          <el-icon :size="17">
            <Download />
          </el-icon>
        </button>
      </div>
    </header>

    <!-- 阅读区 -->
    <main class="relative min-h-0 flex-1">
      <!-- 流式电子书 -->
      <div
        v-show="engine === 'foliate'"
        ref="foliateContainer"
        class="h-full w-full"
      />

      <!-- PDF -->
      <div
        v-if="engine === 'pdf'"
        ref="pdfContainer"
        class="h-full w-full flex items-start justify-center p-4"
        :class="pdfFit === 'page' ? 'overflow-hidden' : 'overflow-auto'"
      >
        <div class="relative overflow-hidden bg-white shadow-lg">
          <canvas ref="pdfCanvas" class="block" />
          <div
            v-if="pdfPageLoading"
            class="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/5"
          >
            <span class="reader-spinner h-8 w-8" />
          </div>
        </div>
      </div>

      <!-- TXT -->
      <div
        v-if="engine === 'txt'"
        ref="txtScrollRef"
        class="h-full w-full overflow-y-auto px-4 py-6 sm:px-8"
        @scroll="onTxtScroll"
      >
        <pre
          class="mx-auto max-w-3xl w-full whitespace-pre-wrap break-words font-normal 2xl:max-w-7xl lg:max-w-5xl md:max-w-4xl xl:max-w-6xl"
          :style="txtStyle"
        >{{ txtContent }}</pre>
      </div>

      <!-- 恢复阅读位置提示 -->
      <Transition name="reader-fade">
        <div
          v-if="resumeNotice"
          class="absolute bottom-4 left-1/2 z-10 max-w-[92vw] flex items-center gap-3 border rounded-full px-4 py-2 text-[11px] shadow-lg backdrop-blur -translate-x-1/2"
          :style="{ backgroundColor: currentTheme.bg, borderColor: currentTheme.border, color: currentTheme.muted }"
        >
          <span class="whitespace-nowrap">已继续上次阅读 · {{ Math.round(progressPercent) }}%</span>
          <button
            type="button"
            class="shrink-0 whitespace-nowrap font-medium"
            :style="{ color: currentTheme.accent }"
            @click="restartFromBeginning"
          >
            从头开始
          </button>
        </div>
      </Transition>
    </main>

    <!-- 底栏 -->
    <footer
      class="reader-bar relative z-20 flex shrink-0 items-center gap-2 border-t px-2 py-2 sm:gap-3 sm:px-5"
      :style="{ backgroundColor: currentTheme.bg, borderColor: currentTheme.border, paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 8px)' }"
    >
      <button
        type="button"
        class="reader-btn"
        :disabled="readerRtl ? !canNext() : !canPrev()"
        :title="readerRtl ? '下一页 (←)' : '上一页 (←)'"
        :aria-label="readerRtl ? '下一页' : '上一页'"
        @click="goSpatial('left')"
      >
        <el-icon :size="18">
          <ArrowLeftBold />
        </el-icon>
      </button>

      <input
        type="range"
        class="reader-range flex-1"
        min="0"
        max="100"
        step="0.5"
        :value="progressPercent"
        :style="progressStyle"
        aria-label="阅读进度"
        @input="onSliderInput"
        @change="onSliderChange"
      >

      <span class="shrink-0 whitespace-nowrap text-center text-[11px] font-mono tabular-nums" :style="{ color: currentTheme.muted }">
        {{ engine === 'pdf' ? `${pdfPage} / ${pdfNumPages} 页` : `${Math.round(progressPercent)}%` }}
      </span>

      <button
        type="button"
        class="reader-btn"
        :disabled="readerRtl ? !canPrev() : !canNext()"
        :title="readerRtl ? '上一页 (→)' : '下一页 (→)'"
        :aria-label="readerRtl ? '上一页' : '下一页'"
        @click="goSpatial('right')"
      >
        <el-icon :size="18">
          <ArrowRightBold />
        </el-icon>
      </button>
    </footer>

    <!-- 目录抽屉 -->
    <Transition name="reader-fade">
      <div v-if="tocVisible" class="absolute inset-0 z-30 flex">
        <div class="h-full max-w-[85vw] w-72 flex flex-col border-r shadow-2xl sm:w-80" :style="{ backgroundColor: currentTheme.bg, borderColor: currentTheme.border }">
          <div class="h-12 flex shrink-0 items-center justify-between border-b px-3" :style="{ borderColor: currentTheme.border }">
            <span class="text-sm font-semibold">
              目录
            </span>
            <button type="button" class="reader-btn" aria-label="关闭目录" @click="tocVisible = false">
              <el-icon :size="17">
                <Close />
              </el-icon>
            </button>
          </div>
          <div class="min-h-0 flex-1 overflow-y-auto p-2">
            <button
              v-for="(item, index) in tocItems"
              :key="`${item.href}-${index}`"
              type="button"
              class="block w-full truncate rounded-lg px-2 py-1.5 text-left text-sm transition hover:bg-black/5"
              :style="{ paddingLeft: `${8 + Math.min(item.depth, 5) * 14}px` }"
              :title="item.label"
              @click="onTocClick(item)"
            >
              {{ item.label }}
            </button>
            <p v-if="!tocItems.length" class="px-3 py-8 text-center text-sm" :style="{ color: currentTheme.muted }">
              暂无目录信息
            </p>
          </div>
        </div>
        <div class="flex-1 bg-black/35" @click="tocVisible = false" />
      </div>
    </Transition>

    <!-- 设置抽屉 -->
    <Transition name="reader-fade">
      <div v-if="settingsVisible" class="absolute inset-0 z-30 flex justify-end">
        <div class="flex-1 bg-black/35" @click="settingsVisible = false" />
        <div class="h-full max-w-[88vw] w-80 flex flex-col border-l shadow-2xl" :style="{ backgroundColor: currentTheme.bg, borderColor: currentTheme.border }">
          <div class="h-12 flex shrink-0 items-center justify-between border-b px-4" :style="{ borderColor: currentTheme.border }">
            <span class="text-sm font-semibold">
              阅读设置
            </span>
            <button type="button" class="reader-btn" aria-label="关闭设置" @click="settingsVisible = false">
              <el-icon :size="17">
                <Close />
              </el-icon>
            </button>
          </div>

          <div class="min-h-0 flex-1 overflow-y-auto p-4 space-y-6">
            <!-- 主题 -->
            <section>
              <h3 class="mb-2 text-xs font-semibold tracking-wide uppercase" :style="{ color: currentTheme.muted }">
                主题
              </h3>
              <div class="grid grid-cols-5 gap-2">
                <button
                  v-for="theme in themes"
                  :key="theme.key"
                  type="button"
                  class="flex flex-col items-center gap-1.5 border rounded-xl p-2 text-[11px] transition"
                  :class="themeKey === theme.key ? 'ring-2 ring-offset-1' : ''"
                  :style="{
                    'backgroundColor': theme.bg,
                    'color': theme.fg,
                    'borderColor': theme.border,
                    '--tw-ring-color': theme.accent,
                    '--tw-ring-offset-color': currentTheme.bg,
                  }"
                  @click="themeKey = theme.key"
                >
                  <span class="text-base font-semibold" :style="{ fontFamily: 'serif' }">Aa</span>
                  <span>{{ theme.label }}</span>
                </button>
              </div>
            </section>

            <!-- 字体与排版（非 PDF） -->
            <template v-if="engine !== 'pdf'">
              <section>
                <div class="mb-2 flex items-center justify-between">
                  <h3 class="text-xs font-semibold tracking-wide uppercase" :style="{ color: currentTheme.muted }">
                    字号
                  </h3>
                  <span class="text-xs font-mono" :style="{ color: currentTheme.muted }">{{ fontSize }}px</span>
                </div>
                <div class="flex items-center gap-2">
                  <button type="button" class="reader-btn border rounded-lg" :style="{ borderColor: currentTheme.border }" aria-label="减小字号" @click="changeFontSize(-1)">
                    A-
                  </button>
                  <input
                    v-model.number="fontSize"
                    type="range"
                    class="reader-range flex-1"
                    min="12"
                    max="32"
                    step="1"
                    :style="{ '--range-progress': `${((fontSize - 12) / 20) * 100}%` }"
                  >
                  <button type="button" class="reader-btn border rounded-lg" :style="{ borderColor: currentTheme.border }" aria-label="增大字号" @click="changeFontSize(1)">
                    A+
                  </button>
                </div>
              </section>

              <section>
                <div class="mb-2 flex items-center justify-between">
                  <h3 class="text-xs font-semibold tracking-wide uppercase" :style="{ color: currentTheme.muted }">
                    行距
                  </h3>
                  <span class="text-xs font-mono" :style="{ color: currentTheme.muted }">{{ Number(lineHeight).toFixed(1) }}</span>
                </div>
                <input
                  v-model.number="lineHeight"
                  type="range"
                  class="reader-range w-full"
                  min="1.3"
                  max="2.6"
                  step="0.1"
                  :style="{ '--range-progress': `${((lineHeight - 1.3) / 1.3) * 100}%` }"
                >
              </section>

              <section>
                <h3 class="mb-2 text-xs font-semibold tracking-wide uppercase" :style="{ color: currentTheme.muted }">
                  字体
                </h3>
                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    class="border rounded-lg px-3 py-2 text-sm transition"
                    :style="{
                      borderColor: fontFamily === 'serif' ? currentTheme.accent : currentTheme.border,
                      color: fontFamily === 'serif' ? currentTheme.accent : currentTheme.fg,
                      fontFamily: 'serif',
                    }"
                    @click="fontFamily = 'serif'"
                  >
                    衬线体
                  </button>
                  <button
                    type="button"
                    class="border rounded-lg px-3 py-2 text-sm transition"
                    :style="{
                      borderColor: fontFamily === 'sans' ? currentTheme.accent : currentTheme.border,
                      color: fontFamily === 'sans' ? currentTheme.accent : currentTheme.fg,
                      fontFamily: 'sans-serif',
                    }"
                    @click="fontFamily = 'sans'"
                  >
                    无衬线体
                  </button>
                </div>
              </section>
            </template>

            <!-- 翻页方式（流式电子书） -->
            <section v-if="engine === 'foliate'">
              <h3 class="mb-2 text-xs font-semibold tracking-wide uppercase" :style="{ color: currentTheme.muted }">
                翻页方式
              </h3>
              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  class="border rounded-lg px-3 py-2 text-sm transition"
                  :style="{
                    borderColor: flow === 'paginated' ? currentTheme.accent : currentTheme.border,
                    color: flow === 'paginated' ? currentTheme.accent : currentTheme.fg,
                  }"
                  @click="flow = 'paginated'"
                >
                  翻页
                </button>
                <button
                  type="button"
                  class="border rounded-lg px-3 py-2 text-sm transition"
                  :style="{
                    borderColor: flow === 'scrolled' ? currentTheme.accent : currentTheme.border,
                    color: flow === 'scrolled' ? currentTheme.accent : currentTheme.fg,
                  }"
                  @click="flow = 'scrolled'"
                >
                  连续滚动
                </button>
              </div>
            </section>

            <!-- PDF 缩放 -->
            <section v-if="engine === 'pdf'">
              <h3 class="mb-2 text-xs font-semibold tracking-wide uppercase" :style="{ color: currentTheme.muted }">
                页面缩放
              </h3>
              <div class="grid grid-cols-2 mb-3 gap-2">
                <button
                  type="button"
                  class="border rounded-lg px-3 py-2 text-sm transition"
                  :style="{
                    borderColor: pdfFit === 'width' ? currentTheme.accent : currentTheme.border,
                    color: pdfFit === 'width' ? currentTheme.accent : currentTheme.fg,
                  }"
                  @click="pdfFit = 'width'"
                >
                  适应宽度
                </button>
                <button
                  type="button"
                  class="border rounded-lg px-3 py-2 text-sm transition"
                  :style="{
                    borderColor: pdfFit === 'page' ? currentTheme.accent : currentTheme.border,
                    color: pdfFit === 'page' ? currentTheme.accent : currentTheme.fg,
                  }"
                  @click="pdfFit = 'page'"
                >
                  适应整页
                </button>
              </div>
              <div v-if="pdfFit === 'page'" class="text-center text-xs leading-relaxed" :style="{ color: currentTheme.muted }">
                已自动缩放至整页显示，切换「适应宽度」可手动缩放
              </div>
              <div v-else class="flex items-center gap-2">
                <button type="button" class="reader-btn border rounded-lg" :style="{ borderColor: currentTheme.border }" aria-label="缩小" @click="changePdfZoom(-0.1)">
                  <el-icon :size="16">
                    <ZoomOut />
                  </el-icon>
                </button>
                <span class="flex-1 text-center text-sm font-mono" :style="{ color: currentTheme.muted }">
                  {{ Math.round(pdfZoom * 100) }}%
                </span>
                <button type="button" class="reader-btn border rounded-lg" :style="{ borderColor: currentTheme.border }" aria-label="放大" @click="changePdfZoom(0.1)">
                  <el-icon :size="16">
                    <ZoomIn />
                  </el-icon>
                </button>
              </div>
            </section>

            <el-button class="!w-full" plain @click="resetReaderSettings">
              恢复默认设置
            </el-button>
          </div>
        </div>
      </div>
    </Transition>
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
  color: inherit;
  opacity: 0.75;
  transition:
    background-color 0.15s ease,
    opacity 0.15s ease;
}

.reader-btn-text {
  width: auto;
  min-width: 34px;
  padding: 0 6px;
  font-size: 12px;
  font-weight: 600;
}

.reader-btn:hover:not(:disabled) {
  background: rgba(127, 127, 127, 0.15);
  opacity: 1;
}

.reader-btn:disabled {
  cursor: default;
  opacity: 0.3;
}

.reader-spinner {
  display: inline-block;
  border: 2px solid rgba(127, 127, 127, 0.25);
  border-top-color: var(--reader-accent, rgb(var(--c-primary)));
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
    var(--reader-accent, rgb(var(--c-primary))) 0%,
    var(--reader-accent, rgb(var(--c-primary))) var(--range-progress),
    rgba(127, 127, 127, 0.25) var(--range-progress),
    rgba(127, 127, 127, 0.25) 100%
  );
}

.reader-range::-webkit-slider-thumb {
  appearance: none;
  width: 13px;
  height: 13px;
  border: 2px solid var(--reader-accent, rgb(var(--c-primary)));
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 4px rgb(0 0 0 / 35%);
}

.reader-range::-moz-range-thumb {
  width: 11px;
  height: 11px;
  border: 2px solid var(--reader-accent, rgb(var(--c-primary)));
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

.book-reader ::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

.book-reader ::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: rgba(127, 127, 127, 0.3);
}

.book-reader ::-webkit-scrollbar-track {
  background: transparent;
}

:deep(foliate-view) {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
