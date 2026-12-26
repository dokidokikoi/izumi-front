<script setup lang="ts">
import type {
  Book,
  BookLibrary,
  BookQueue,
  BookQueueDetail,
  BookQueueItem,
  BookReadingState,
  BookScanResult,
} from '~/types'
import {
  ArrowDown,
  ArrowUp,
  Delete,
  Edit,
  FolderAdd,
  FolderOpened,
  Plus,
  Refresh,
  Search,
  Sort,
  Upload,
  View,
} from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox, ElNotification } from 'element-plus'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { bookApi, getBookLibraryRoots } from '~/apis/book'
import BookAddToQueueDialog from '~/components/book/BookAddToQueueDialog.vue'
import BookCard from '~/components/book/BookCard.vue'
import BookCover from '~/components/book/BookCover.vue'
import BookDetailDialog from '~/components/book/BookDetailDialog.vue'
import BookQueueDialog from '~/components/book/BookQueueDialog.vue'
import { useWsNotify } from '~/composables/useWsNotify'
import {
  BOOK_ACCEPT,
  BOOK_FORMAT_OPTIONS,
  bookDisplayName,
  bookFormatLabel,
  bookProgress,
  bookReadActionLabel,
  bookStatus,
  bookStatusLabel,
  consumeBooksReturnScroll,
  pickDefaultQueue,
  saveBooksReturnState,
  sortBookQueues,
} from '~/utils/book'
import { formatFileSize } from '~/utils/comic'

defineOptions({ name: 'BooksPage' })

type ViewMode = 'queues' | 'library'

const route = useRoute()
const router = useRouter()
const { on: onWs } = useWsNotify()

const viewMode = ref<ViewMode>('queues')

// --- 队列 ---
const queues = ref<BookQueue[]>([])
const queuesLoading = ref(true)
const queuesError = ref(false)
const activeQueueId = ref<number | null>(null)
const activeQueue = computed(() => queues.value.find(q => q.id === activeQueueId.value) ?? null)
const queueDetail = ref<BookQueueDetail | null>(null)
const queueLoading = ref(false)
const queueError = ref(false)
const queueBooks = computed(() => queueDetail.value?.items ?? [])
const queueExistingIds = computed(() => queueBooks.value.map(item => item.book_id))
let queueToken = 0

// --- 队列弹窗 ---
const queueDialogVisible = ref(false)
const queueDialogMode = ref<'create' | 'edit'>('create')
const queueDialogLoading = ref(false)
const editingQueue = ref<BookQueue | null>(null)
const pendingQueueBook = ref<Book | null>(null)
const showAddBooks = ref(false)

// --- 拖拽排序 ---
const dragIndex = ref<number | null>(null)
const dragOverIndex = ref<number | null>(null)

// --- 书库 ---
const libraries = ref<BookLibrary[]>([])
const filters = reactive({
  keyword: '',
  format: '',
  library: '',
  reading_state: '' as BookReadingState,
  order_by: 'id desc',
})
const books = ref<Book[]>([])
const booksTotal = ref(0)
const booksLoading = ref(false)
const booksInitialLoading = ref(false)
const booksHasMore = ref(false)
const booksError = ref(false)
const bookPage = ref(1)
const BOOK_PAGE_SIZE = 24
const sentinel = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | null = null
let scrollEl: HTMLElement | null = null
let booksToken = 0

const readingStateOptions = [
  { label: '全部状态', value: '' },
  { label: '未读', value: 'unread' },
  { label: '阅读中', value: 'reading' },
  { label: '已读完', value: 'finished' },
] as const

const orderOptions = [
  { label: '最新导入', value: 'id desc' },
  { label: '最早导入', value: 'id asc' },
  { label: '书名 A-Z', value: 'title asc' },
  { label: '书名 Z-A', value: 'title desc' },
  { label: '作者 A-Z', value: 'author asc' },
  { label: '最近阅读', value: 'last_read_at desc' },
  { label: '随机排序', value: 'random' },
] as const

const hasActiveFilters = computed(() => (
  !!filters.keyword.trim()
  || !!filters.format
  || !!filters.library
  || !!filters.reading_state
  || filters.order_by !== 'id desc'
))

// --- 详情 ---
const detailVisible = ref(false)
const selectedBook = ref<Book | null>(null)

// --- 导入 / 上传 ---
const importingAll = ref(false)
const loadAllPending = ref(false)
const importPathVisible = ref(false)
const importPath = ref('')
const importingOne = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const uploadProgress = ref(0)
let fallbackTimer: ReturnType<typeof setTimeout> | undefined
let offWs: (() => void) | undefined

function updateQueueCount(queueId: number, delta: number) {
  queues.value = sortBookQueues(queues.value.map(q => (
    q.id === queueId
      ? { ...q, item_count: Math.max(0, q.item_count + delta) }
      : q
  )))
}

async function loadQueues(options: { selectId?: number } = {}) {
  queuesLoading.value = true
  queuesError.value = false
  try {
    const res = await bookApi.queues()
    queues.value = sortBookQueues(res.data?.list ?? [])
    if (!queues.value.length) {
      activeQueueId.value = null
      queueDetail.value = null
      return
    }
    const desired = options.selectId ?? activeQueueId.value
    const exists = desired != null ? queues.value.find(q => q.id === desired) : null
    activeQueueId.value = exists?.id ?? pickDefaultQueue(queues.value)?.id ?? queues.value[0]!.id
  }
  catch {
    queuesError.value = true
  }
  finally {
    queuesLoading.value = false
  }
}

async function loadQueueDetail(id?: number | null) {
  const qid = id ?? activeQueueId.value
  if (!qid) {
    queueDetail.value = null
    return
  }
  const token = ++queueToken
  queueLoading.value = true
  queueError.value = false
  try {
    const res = await bookApi.queueDetail(qid)
    if (token !== queueToken)
      return
    queueDetail.value = res.data ?? null
    if (queueDetail.value?.queue)
      updateQueueCount(qid, queueDetail.value.queue.item_count - (queues.value.find(q => q.id === qid)?.item_count ?? 0))
  }
  catch {
    if (token !== queueToken)
      return
    queueError.value = true
    queueDetail.value = null
  }
  finally {
    if (token === queueToken)
      queueLoading.value = false
  }
}

function selectQueue(id: number) {
  if (activeQueueId.value === id && queueDetail.value?.queue.id === id)
    return
  activeQueueId.value = id
  queueDetail.value = null
  void loadQueueDetail(id)
  const query: Record<string, any> = { ...route.query, queue: String(id) }
  delete query.view
  router.replace({ path: '/books', query }).catch(() => {})
}

async function refreshQueuesAndDetail() {
  await loadQueues({ selectId: activeQueueId.value ?? undefined })
  if (activeQueueId.value)
    await loadQueueDetail(activeQueueId.value)
}

async function refreshQueuesOnly() {
  await loadQueues({ selectId: activeQueueId.value ?? undefined })
}

async function refreshAllData() {
  await Promise.all([
    loadLibraries(),
    loadQueues({ selectId: activeQueueId.value ?? undefined }),
  ])
  if (activeQueueId.value)
    await loadQueueDetail(activeQueueId.value)
  if (viewMode.value === 'library')
    await loadBooks(true)
}

// --- 队列操作 ---
function openCreateQueue(book?: Book | null) {
  pendingQueueBook.value = book ?? null
  queueDialogMode.value = 'create'
  editingQueue.value = null
  queueDialogVisible.value = true
}

function openEditQueue(queue: BookQueue) {
  pendingQueueBook.value = null
  queueDialogMode.value = 'edit'
  editingQueue.value = queue
  queueDialogVisible.value = true
}

async function onQueueDialogSubmit(data: { name: string, description: string }) {
  queueDialogLoading.value = true
  try {
    if (queueDialogMode.value === 'edit' && editingQueue.value) {
      const res = await bookApi.updateQueue(editingQueue.value.id, data)
      const updated = res.data
      if (updated) {
        queues.value = sortBookQueues(queues.value.map(q => q.id === updated.id ? updated : q))
        if (queueDetail.value?.queue.id === updated.id) {
          queueDetail.value = {
            ...queueDetail.value,
            queue: { ...queueDetail.value.queue, ...updated, item_count: queueDetail.value.queue.item_count },
          }
        }
      }
      ElMessage.success('队列已更新')
      queueDialogVisible.value = false
    }
    else {
      const res = await bookApi.createQueue(data)
      const created = res.data
      queueDialogVisible.value = false
      if (!created)
        return
      queues.value = sortBookQueues([...queues.value, created])
      ElMessage.success(`已创建队列「${created.name}」`)
      const pendingBook = pendingQueueBook.value
      pendingQueueBook.value = null
      if (pendingBook) {
        try {
          await bookApi.addQueueBooks(created.id, [pendingBook.id])
          ElMessage.success(`已将《${bookDisplayName(pendingBook)}》加入「${created.name}」`)
        }
        catch {}
        await loadQueues({ selectId: created.id })
      }
      selectQueue(created.id)
    }
  }
  catch {}
  finally {
    queueDialogLoading.value = false
    pendingQueueBook.value = null
  }
}

async function deleteActiveQueue() {
  const queue = activeQueue.value
  if (!queue || queue.is_default)
    return
  try {
    await ElMessageBox.confirm(
      `确定要删除队列「${queue.name}」吗？队列中的书籍仍会保留在书库中。`,
      '删除队列',
      { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' },
    )
  }
  catch {
    return
  }
  try {
    await bookApi.deleteQueue(queue.id)
    ElMessage.success('队列已删除')
    activeQueueId.value = null
    await loadQueues()
    if (activeQueueId.value)
      await loadQueueDetail(activeQueueId.value)
  }
  catch {}
}

async function handleAddToQueue({ queueId, book }: { queueId: number, book: Book }) {
  const queue = queues.value.find(q => q.id === queueId)
  try {
    const res = await bookApi.addQueueBooks(queueId, [book.id])
    ElMessage.success(`已将《${bookDisplayName(book)}》加入「${queue?.name ?? '队列'}」`)
    await refreshQueuesOnly()
    if (activeQueueId.value === queueId && res.data)
      queueDetail.value = res.data
  }
  catch {}
}

async function handleRemoveFromQueue(item: BookQueueItem) {
  const queue = activeQueue.value
  if (!queue)
    return
  try {
    await ElMessageBox.confirm(
      `将《${bookDisplayName(item.book)}》从「${queue.name}」移除？书籍仍会保留在书库中。`,
      '移出队列',
      { confirmButtonText: '移除', cancelButtonText: '取消', type: 'warning' },
    )
  }
  catch {
    return
  }
  try {
    await bookApi.removeQueueBook(queue.id, item.book_id)
    if (queueDetail.value) {
      queueDetail.value = {
        ...queueDetail.value,
        items: queueDetail.value.items.filter(i => i.book_id !== item.book_id),
        queue: { ...queueDetail.value.queue, item_count: Math.max(0, queueDetail.value.queue.item_count - 1) },
      }
    }
    updateQueueCount(queue.id, -1)
    ElMessage.success('已从队列移除')
  }
  catch {}
}

async function applyOrder(items: BookQueueItem[]) {
  const qid = activeQueueId.value
  if (!qid || !queueDetail.value)
    return
  const normalized = items.map((item, index) => ({ ...item, sort: index }))
  queueDetail.value = { ...queueDetail.value, items: normalized }
  try {
    const res = await bookApi.reorderQueue(qid, normalized.map(item => item.book_id))
    if (res.data)
      queueDetail.value = res.data
  }
  catch {
    ElMessage.error('排序保存失败，已恢复')
    await loadQueueDetail(qid)
  }
}

function moveQueueItem(index: number, delta: number) {
  if (!queueDetail.value)
    return
  const target = index + delta
  if (target < 0 || target >= queueDetail.value.items.length)
    return
  const items = [...queueDetail.value.items]
  const [moved] = items.splice(index, 1)
  if (!moved)
    return
  items.splice(target, 0, moved)
  void applyOrder(items)
}

function onDragStart(index: number, event: DragEvent) {
  dragIndex.value = index
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(index))
  }
}

function onDragOver(index: number, event: DragEvent) {
  if (dragIndex.value == null)
    return
  event.preventDefault()
  dragOverIndex.value = index
}

function onDrop(index: number, event: DragEvent) {
  event.preventDefault()
  const from = dragIndex.value
  dragIndex.value = null
  dragOverIndex.value = null
  if (from == null || from === index || !queueDetail.value)
    return
  const items = [...queueDetail.value.items]
  const [moved] = items.splice(from, 1)
  if (!moved)
    return
  items.splice(index, 0, moved)
  void applyOrder(items)
}

function onDragEnd() {
  dragIndex.value = null
  dragOverIndex.value = null
}

function onQueueAdded(detail: BookQueueDetail) {
  queueDetail.value = detail
  if (detail.queue) {
    queues.value = sortBookQueues(queues.value.map(q => (
      q.id === detail.queue.id ? { ...q, item_count: detail.queue.item_count } : q
    )))
  }
}

// --- 书库加载 ---
async function loadLibraries() {
  try {
    const res = await bookApi.libraries()
    libraries.value = res.data?.list ?? []
  }
  catch {}
}

async function loadBooks(reset: boolean) {
  if (!reset && (booksLoading.value || !booksHasMore.value))
    return
  const token = reset ? ++booksToken : booksToken
  if (reset) {
    bookPage.value = 1
    booksError.value = false
    booksInitialLoading.value = books.value.length === 0
    booksLoading.value = true
  }
  else {
    booksLoading.value = true
  }
  const page = reset ? 1 : bookPage.value
  try {
    const res = await bookApi.search({
      keyword: filters.keyword.trim(),
      format: filters.format,
      library: filters.library || undefined,
      reading_state: filters.reading_state,
      page,
      page_size: BOOK_PAGE_SIZE,
      order_by: filters.order_by,
    })
    if (token !== booksToken)
      return
    const rows = res.data?.list ?? []
    booksTotal.value = res.data?.total ?? rows.length
    if (reset) {
      books.value = rows
    }
    else {
      const existing = new Set(books.value.map(b => b.id))
      const fresh = rows.filter(b => !existing.has(b.id))
      books.value.push(...fresh)
      if (rows.length > 0 && fresh.length === 0) {
        booksHasMore.value = false
        bookPage.value = page + 1
        booksError.value = false
        return
      }
    }
    bookPage.value = page + 1
    booksHasMore.value = rows.length > 0 && books.value.length < booksTotal.value
    booksError.value = false
  }
  catch {
    if (token === booksToken) {
      booksError.value = true
      if (reset)
        books.value = []
    }
  }
  finally {
    if (token === booksToken) {
      booksLoading.value = false
      booksInitialLoading.value = false
      ensureViewportFilled()
    }
  }
}

function searchLibraryNow() {
  void loadBooks(true)
}

function resetFilters() {
  filters.keyword = ''
  filters.format = ''
  filters.library = ''
  filters.reading_state = ''
  filters.order_by = 'id desc'
  void loadBooks(true)
}

function isNearBottom(margin = 360) {
  if (scrollEl)
    return scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight <= margin
  return document.documentElement.scrollHeight - window.scrollY - window.innerHeight <= margin
}

function maybeLoadMore() {
  if (viewMode.value !== 'library' || booksInitialLoading.value || booksLoading.value || !booksHasMore.value || booksError.value)
    return
  void loadBooks(false)
}

function onLibraryScroll() {
  if (viewMode.value !== 'library')
    return
  if (isNearBottom(360))
    maybeLoadMore()
}

function ensureViewportFilled() {
  nextTick(() => {
    if (viewMode.value !== 'library' || !booksHasMore.value || booksLoading.value || booksError.value)
      return
    if (isNearBottom(240))
      void loadBooks(false)
  })
}

function setupObserver() {
  observer?.disconnect()
  if (!sentinel.value || viewMode.value !== 'library')
    return
  observer = new IntersectionObserver((entries) => {
    if (entries.some(entry => entry.isIntersecting))
      maybeLoadMore()
  }, {
    root: scrollEl ?? null,
    rootMargin: '400px 0px',
  })
  observer.observe(sentinel.value)
}

async function switchView(mode: ViewMode) {
  if (viewMode.value === mode)
    return
  viewMode.value = mode
  const query: Record<string, any> = { ...route.query }
  if (mode === 'library') {
    query.view = 'library'
    delete query.queue
  }
  else {
    delete query.view
    if (activeQueueId.value)
      query.queue = String(activeQueueId.value)
  }
  router.replace({ path: '/books', query }).catch(() => {})
  if (mode === 'library') {
    void loadLibraries()
    void loadBooks(true)
    await nextTick()
    setupObserver()
  }
  else if (!queues.value.length) {
    await refreshQueuesAndDetail()
  }
  else if (activeQueueId.value) {
    void loadQueueDetail(activeQueueId.value)
  }
}

function refreshCurrentView() {
  if (viewMode.value === 'queues')
    return refreshQueuesAndDetail()
  void loadLibraries()
  return loadBooks(true)
}

// --- 详情 / 阅读 ---
function openDetail(book: Book) {
  selectedBook.value = book
  detailVisible.value = true
}

function readBook(book: Book) {
  detailVisible.value = false
  const scrollTop = scrollEl ? scrollEl.scrollTop : window.scrollY
  saveBooksReturnState({ path: route.fullPath, scrollTop })
  router.push(`/books/${book.id}/read`)
}

async function restoreMainScroll(top: number) {
  if (!(top > 0))
    return
  const apply = () => {
    if (scrollEl)
      scrollEl.scrollTop = top
    else
      window.scrollTo(0, top)
  }
  await nextTick()
  apply()
  if (viewMode.value === 'library') {
    let extraPages = 0
    while (extraPages < 20) {
      const scroller = scrollEl
      if (
        !scroller
        || !booksHasMore.value
        || booksLoading.value
        || booksError.value
        || scroller.scrollHeight >= top + scroller.clientHeight
      ) {
        break
      }
      extraPages++
      await loadBooks(false)
      await nextTick()
    }
    apply()
  }
  if (typeof requestAnimationFrame === 'function') {
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    apply()
  }
}

function syncBookEverywhere(updated: Book) {
  if (selectedBook.value?.id === updated.id)
    selectedBook.value = updated
  const idx = books.value.findIndex(b => b.id === updated.id)
  if (idx >= 0)
    books.value[idx] = updated
  if (queueDetail.value) {
    queueDetail.value = {
      ...queueDetail.value,
      items: queueDetail.value.items.map(item => (
        item.book_id === updated.id ? { ...item, book: updated } : item
      )),
    }
  }
}

function onBookSaved(updated: Book) {
  syncBookEverywhere(updated)
}

function onBookDeleted(id: number) {
  books.value = books.value.filter(b => b.id !== id)
  booksTotal.value = Math.max(0, booksTotal.value - 1)
  if (queueDetail.value) {
    const before = queueDetail.value.items.length
    queueDetail.value = {
      ...queueDetail.value,
      items: queueDetail.value.items.filter(item => item.book_id !== id),
    }
    const removed = before - queueDetail.value.items.length
    if (removed > 0) {
      queueDetail.value.queue = {
        ...queueDetail.value.queue,
        item_count: Math.max(0, queueDetail.value.queue.item_count - removed),
      }
      updateQueueCount(queueDetail.value.queue.id, -removed)
    }
  }
  selectedBook.value = null
  void refreshQueuesOnly()
}

// --- 导入 / 上传 ---
function handleBookLoadEvent() {
  loadAllPending.value = false
  importingAll.value = false
  clearTimeout(fallbackTimer)
  setTimeout(() => void refreshAllData(), 500)
}

async function importAll() {
  if (importingAll.value || loadAllPending.value)
    return
  const roots = await getBookLibraryRoots()
  if (!roots.length) {
    try {
      await ElMessageBox.confirm(
        '尚未配置书库路径，请先在系统设置中添加 book_library 路径。',
        '提示',
        { confirmButtonText: '前往设置', cancelButtonText: '取消', type: 'info' },
      )
      router.push('/policy')
    }
    catch {}
    return
  }
  try {
    await ElMessageBox.confirm(
      `将扫描以下书库目录中的书籍文件（EPUB / PDF / MOBI / AZW3 / AZW / FB2 / TXT / CBZ）并导入：\n${roots.join('、')}\n\n扫描会解析元数据并生成封面，可能需要一些时间。`,
      '导入书籍库',
      { confirmButtonText: '开始导入', cancelButtonText: '取消', type: 'warning' },
    )
  }
  catch {
    return
  }
  importingAll.value = true
  try {
    const res = await bookApi.loadAll()
    loadAllPending.value = true
    fallbackTimer = setTimeout(() => {
      loadAllPending.value = false
      void refreshAllData()
    }, 10 * 60 * 1000)
    ElNotification({
      title: '导入任务已开始',
      message: `共发现 ${res.data?.total ?? 0} 本可导入书籍，可在任务中心查看进度。`,
      type: 'success',
      duration: 8000,
      onClick: () => router.push('/task'),
    })
  }
  catch {
    ElMessage.error('导入失败，请稍后重试')
  }
  finally {
    importingAll.value = false
  }
}

async function importOne() {
  const path = importPath.value.trim()
  if (!path) {
    ElMessage.warning('请输入书籍文件或目录的绝对路径')
    return
  }
  importingOne.value = true
  try {
    const res = await bookApi.load(path)
    const total = res.data?.total ?? 0
    ElMessage.success(total ? `已提交 ${total} 本书籍，正在后台解析` : '未发现受支持格式的书籍文件')
    importPathVisible.value = false
    importPath.value = ''
  }
  catch {
    ElMessage.error('导入失败，请检查路径')
  }
  finally {
    importingOne.value = false
  }
}

function triggerUpload() {
  fileInput.value?.click()
}

async function onFilesSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (!files.length)
    return
  uploading.value = true
  uploadProgress.value = 0
  try {
    const res = await bookApi.upload(files, percent => uploadProgress.value = percent)
    const result = res.data as BookScanResult | undefined
    const parts: string[] = []
    if (result?.created)
      parts.push(`新增 ${result.created} 本`)
    if (result?.updated)
      parts.push(`更新 ${result.updated} 本`)
    if (result?.failed)
      parts.push(`失败 ${result.failed} 本`)
    if (result?.ignored?.length)
      parts.push(`忽略 ${result.ignored.length} 个不支持的文件`)
    ElNotification({
      title: result?.failed ? '上传完成（部分失败）' : '上传完成',
      message: parts.join('，') || '没有新的书籍',
      type: result?.failed ? 'warning' : 'success',
      duration: 6000,
    })
    await refreshAllData()
  }
  catch {}
  finally {
    uploading.value = false
    uploadProgress.value = 0
  }
}

// --- 生命周期 ---
watch(
  () => [filters.format, filters.library, filters.reading_state, filters.order_by],
  () => {
    if (viewMode.value === 'library')
      void loadBooks(true)
  },
)

watch(sentinel, () => {
  setupObserver()
})

watch(viewMode, (mode) => {
  if (mode !== 'library')
    observer?.disconnect()
})

onMounted(async () => {
  scrollEl = document.querySelector<HTMLElement>('.mainRef')
  scrollEl?.addEventListener('scroll', onLibraryScroll, { passive: true })
  window.addEventListener('scroll', onLibraryScroll, { passive: true })
  if (route.query.view === 'library')
    viewMode.value = 'library'
  const savedScrollTop = consumeBooksReturnScroll(route.fullPath)
  const queryQueue = Number(route.query.queue)
  await loadQueues({ selectId: Number.isFinite(queryQueue) && queryQueue > 0 ? queryQueue : undefined })
  if (viewMode.value === 'library') {
    await loadLibraries()
    await loadBooks(true)
    await nextTick()
    setupObserver()
  }
  else {
    if (activeQueueId.value)
      await loadQueueDetail(activeQueueId.value)
    void loadLibraries()
  }
  await restoreMainScroll(savedScrollTop)
  offWs = onWs(({ event }) => {
    if (event === 'book:load')
      handleBookLoadEvent()
  })
})

onBeforeUnmount(() => {
  observer?.disconnect()
  scrollEl?.removeEventListener('scroll', onLibraryScroll)
  window.removeEventListener('scroll', onLibraryScroll)
  clearTimeout(fallbackTimer)
  offWs?.()
})
</script>

<template>
  <div class="mx-auto max-w-[1600px] px-4 py-6 lg:px-8 sm:px-6">
    <!-- 标题与操作 -->
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0 flex items-center gap-3">
        <div class="book-gradient h-11 w-11 flex shrink-0 items-center justify-center rounded-2xl text-text shadow-lg shadow-primary/20">
          <div i-carbon-catalog class="h-5.5 w-5.5" />
        </div>
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <h1 class="truncate text-2xl text-main font-extrabold tracking-tight">
              书籍
            </h1>
            <span class="shrink-0 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs text-primary font-semibold">
              {{ viewMode === 'queues' ? queues.length : booksTotal }}
            </span>
          </div>
          <p class="mt-0.5 truncate text-xs text-muted">
            {{ viewMode === 'queues' ? '阅读队列 · 默认展示待阅读队列' : '书库管理 · 支持 EPUB / PDF / MOBI / AZW3 等格式' }}
          </p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <el-button :icon="FolderAdd" @click="importPathVisible = true">
          导入单个
        </el-button>
        <el-button :icon="Upload" :loading="uploading" @click="triggerUpload">
          {{ uploading ? `上传 ${uploadProgress}%` : '上传书籍' }}
        </el-button>
        <el-button type="primary" :icon="FolderOpened" :loading="importingAll || loadAllPending" @click="importAll">
          {{ loadAllPending ? '导入中…' : '导入全部' }}
        </el-button>
        <el-button
          :icon="Refresh"
          circle
          :loading="viewMode === 'queues' ? queueLoading : booksLoading"
          title="刷新"
          aria-label="刷新"
          @click="refreshCurrentView"
        />
        <input
          ref="fileInput"
          type="file"
          class="hidden"
          :accept="BOOK_ACCEPT"
          multiple
          @change="onFilesSelected"
        >
      </div>
    </div>

    <!-- 视图切换 -->
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div class="inline-flex border border-base rounded-xl bg-card p-1 shadow-sm">
        <button
          type="button"
          class="flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm transition"
          :class="viewMode === 'queues' ? 'bg-primary text-text font-semibold shadow-sm' : 'text-muted hover:text-main'"
          @click="switchView('queues')"
        >
          <el-icon :size="15">
            <View />
          </el-icon>
          阅读队列
        </button>
        <button
          type="button"
          class="flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm transition"
          :class="viewMode === 'library' ? 'bg-primary text-text font-semibold shadow-sm' : 'text-muted hover:text-main'"
          @click="switchView('library')"
        >
          <el-icon :size="15">
            <FolderOpened />
          </el-icon>
          书库
        </button>
      </div>

      <span v-if="viewMode === 'queues'" class="text-xs text-muted">
        支持 EPUB、PDF、MOBI、AZW3、AZW、FB2、TXT、CBZ
      </span>
    </div>

    <!-- ============ 阅读队列视图 ============ -->
    <template v-if="viewMode === 'queues'">
      <!-- 队列列表加载 -->
      <div v-if="queuesLoading && !queues.length" class="space-y-4">
        <div class="flex gap-2">
          <div v-for="i in 3" :key="i" class="h-9 w-32 animate-pulse rounded-xl bg-input" />
        </div>
        <div class="border border-base rounded-2xl bg-card p-4">
          <div v-for="i in 4" :key="i" class="mb-3 flex gap-3 last:mb-0">
            <div class="h-24 w-16 shrink-0 animate-pulse rounded-lg bg-input" />
            <div class="flex-1 py-1 space-y-2">
              <div class="h-4 w-1/2 animate-pulse rounded bg-input" />
              <div class="h-3 w-1/3 animate-pulse rounded bg-input" />
            </div>
          </div>
        </div>
      </div>

      <!-- 队列加载失败 -->
      <div
        v-else-if="queuesError && !queues.length"
        class="flex flex-col items-center border border-base rounded-2xl from-card to-page bg-gradient-to-b px-6 py-16 text-center"
      >
        <h3 class="mb-2 text-lg text-main font-semibold">
          阅读队列加载失败
        </h3>
        <p class="mb-6 text-sm text-muted">
          请确认后端服务可用后重试
        </p>
        <el-button :icon="Refresh" @click="refreshQueuesAndDetail">
          重试
        </el-button>
      </div>

      <template v-else>
        <!-- 队列标签页 -->
        <div class="mb-4 flex flex-wrap items-center gap-2">
          <button
            v-for="queue in queues"
            :key="queue.id"
            type="button"
            class="group inline-flex items-center gap-2 border rounded-xl px-3 py-2 text-sm transition"
            :class="activeQueueId === queue.id
              ? 'border-primary/40 bg-primary/10 text-primary font-semibold shadow-sm'
              : 'border-base bg-card text-muted hover:border-primary/30 hover:text-main'"
            @click="selectQueue(queue.id)"
          >
            <div
              :class="queue.is_default ? 'i-carbon-bookmark-filled' : 'i-carbon-list-boxes'"
              class="h-4 w-4 shrink-0 opacity-80"
            />
            <span class="max-w-40 truncate">
              {{ queue.name }}
            </span>
            <span
              class="rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums"
              :class="activeQueueId === queue.id ? 'bg-primary/15 text-primary' : 'bg-input text-muted'"
            >
              {{ queue.item_count }}
            </span>
          </button>

          <el-button :icon="Plus" size="default" @click="openCreateQueue()">
            新建队列
          </el-button>
        </div>

        <!-- 当前队列头部 -->
        <div v-if="activeQueue" class="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="truncate text-xl text-main font-bold">
                {{ activeQueue.name }}
              </h2>
              <span
                v-if="activeQueue.is_default"
                class="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary font-semibold"
              >
                默认
              </span>
              <span class="shrink-0 rounded-full bg-input px-2 py-0.5 text-[11px] text-muted tabular-nums">
                {{ queueBooks.length }} 本
              </span>
            </div>
            <p class="mt-1 text-sm text-muted">
              {{ activeQueue.description || '按顺序阅读队列中的书籍，可拖动调整顺序' }}
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <el-button type="primary" :icon="Plus" @click="showAddBooks = true">
              添加书籍
            </el-button>
            <el-button :icon="Edit" @click="openEditQueue(activeQueue)">
              编辑队列
            </el-button>
            <el-button
              v-if="!activeQueue.is_default"
              type="danger"
              plain
              :icon="Delete"
              @click="deleteActiveQueue"
            >
              删除
            </el-button>
            <el-button
              :icon="Refresh"
              circle
              :loading="queueLoading"
              title="刷新队列"
              aria-label="刷新队列"
              @click="loadQueueDetail()"
            />
          </div>
        </div>

        <!-- 队列首次加载失败 -->
        <div
          v-if="queueError && !queueLoading"
          class="flex flex-col items-center border border-base rounded-2xl from-card to-page bg-gradient-to-b px-6 py-16 text-center"
        >
          <h3 class="mb-2 text-lg text-main font-semibold">
            队列加载失败
          </h3>
          <p class="mb-6 text-sm text-muted">
            请稍后重试
          </p>
          <el-button :icon="Refresh" @click="loadQueueDetail()">
            重试
          </el-button>
        </div>

        <!-- 队列骨架 -->
        <div v-else-if="queueLoading && !queueBooks.length" class="space-y-3">
          <div v-for="i in 4" :key="i" class="flex items-center gap-3 border border-base rounded-2xl bg-card p-3">
            <div class="h-24 w-16 shrink-0 animate-pulse rounded-lg bg-input" />
            <div class="flex-1 space-y-2">
              <div class="h-4 w-1/3 animate-pulse rounded bg-input" />
              <div class="h-3 w-1/4 animate-pulse rounded bg-input" />
              <div class="h-1.5 w-1/2 animate-pulse rounded bg-input" />
            </div>
            <div class="h-8 w-24 animate-pulse rounded-lg bg-input" />
          </div>
        </div>

        <!-- 空队列 -->
        <div
          v-else-if="!queueBooks.length"
          class="flex flex-col items-center border border-base rounded-2xl from-card to-page bg-gradient-to-b px-6 py-16 text-center"
        >
          <div class="mb-5 h-20 w-20 flex items-center justify-center rounded-2xl bg-primary/10 text-primary shadow-inner">
            <div i-carbon-catalog class="h-9 w-9" />
          </div>
          <h3 class="mb-2 text-lg text-main font-semibold">
            这个队列还没有书
          </h3>
          <p class="mb-6 max-w-md text-sm text-muted">
            {{ activeQueue?.is_default
              ? '「待阅读」队列默认为空，可以从书库中挑选想读的书籍加入队列。'
              : '从书库中挑选书籍加入这个队列，规划你的阅读顺序。' }}
          </p>
          <div class="flex flex-wrap items-center justify-center gap-2">
            <el-button type="primary" :icon="Plus" @click="showAddBooks = true">
              添加书籍
            </el-button>
            <el-button :icon="FolderOpened" @click="switchView('library')">
              去书库看看
            </el-button>
          </div>
        </div>

        <!-- 队列书籍列表 -->
        <div v-else class="space-y-3">
          <div
            v-for="(item, index) in queueBooks"
            :key="item.id"
            class="group relative flex items-stretch gap-3 border border-base rounded-2xl bg-card p-3 shadow-sm transition-all duration-200 hover:border-primary/30 hover:shadow-md"
            :class="[
              dragIndex === index ? 'opacity-50' : '',
              dragOverIndex === index && dragIndex !== index ? 'border-primary ring-2 ring-primary/20' : '',
            ]"
            draggable="true"
            @dragstart="onDragStart(index, $event)"
            @dragover="onDragOver(index, $event)"
            @drop="onDrop(index, $event)"
            @dragend="onDragEnd"
          >
            <!-- 序号与排序按钮 -->
            <div class="w-8 flex shrink-0 flex-col items-center justify-center gap-1">
              <span class="text-sm text-muted font-bold tabular-nums">
                {{ index + 1 }}
              </span>
              <button
                type="button"
                class="h-6 w-6 flex items-center justify-center rounded text-muted transition disabled:cursor-default hover:bg-input hover:text-primary disabled:opacity-30"
                :disabled="index === 0"
                title="上移"
                aria-label="上移"
                @click="moveQueueItem(index, -1)"
              >
                <el-icon :size="13">
                  <ArrowUp />
                </el-icon>
              </button>
              <button
                type="button"
                class="h-6 w-6 flex items-center justify-center rounded text-muted transition disabled:cursor-default hover:bg-input hover:text-primary disabled:opacity-30"
                :disabled="index === queueBooks.length - 1"
                title="下移"
                aria-label="下移"
                @click="moveQueueItem(index, 1)"
              >
                <el-icon :size="13">
                  <ArrowDown />
                </el-icon>
              </button>
            </div>

            <!-- 封面 -->
            <button
              type="button"
              class="h-24 w-16 shrink-0 cursor-pointer overflow-hidden border border-base rounded-lg shadow-sm"
              :title="bookDisplayName(item.book)"
              @click="openDetail(item.book)"
            >
              <BookCover :book="item.book" rounded="rounded-lg" />
            </button>

            <!-- 信息 -->
            <div class="min-w-0 flex flex-1 flex-col justify-center gap-1.5 py-0.5">
              <div class="min-w-0 flex items-center gap-2">
                <button
                  type="button"
                  class="min-w-0 truncate text-left text-base text-main font-semibold transition-colors hover:text-primary"
                  :title="bookDisplayName(item.book)"
                  @click="openDetail(item.book)"
                >
                  {{ bookDisplayName(item.book) }}
                </button>
                <span class="shrink-0 rounded bg-input px-1.5 py-0.5 text-[10px] text-muted font-medium">
                  {{ bookFormatLabel(item.book.format) }}
                </span>
                <span
                  class="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium"
                  :class="bookStatus(item.book) === 'finished'
                    ? 'bg-success/10 text-success'
                    : bookStatus(item.book) === 'reading'
                      ? 'bg-primary/10 text-primary'
                      : 'bg-input text-muted'"
                >
                  {{ bookStatusLabel(item.book) }}
                </span>
              </div>
              <p class="truncate text-xs text-muted">
                {{ item.book.author || '未知作者' }}
                <template v-if="item.book.size">
                  · {{ formatFileSize(item.book.size) }}
                </template>
              </p>
              <div v-if="bookProgress(item.book) > 0" class="max-w-sm">
                <div class="h-1.5 w-full overflow-hidden rounded-full bg-input">
                  <div
                    class="h-full rounded-full transition-all"
                    :class="bookStatus(item.book) === 'finished' ? 'bg-success' : 'bg-primary'"
                    :style="{ width: `${bookProgress(item.book)}%` }"
                  />
                </div>
              </div>
            </div>

            <!-- 操作 -->
            <div class="flex shrink-0 items-center self-center gap-1.5">
              <el-button
                type="primary"
                size="small"
                :icon="View"
                @click="readBook(item.book)"
              >
                {{ bookReadActionLabel(item.book) }}
              </el-button>
              <el-button
                size="small"
                circle
                :icon="Delete"
                title="移出队列"
                aria-label="移出队列"
                @click="handleRemoveFromQueue(item)"
              />
            </div>
          </div>

          <p class="pt-1 text-center text-[11px] text-muted">
            拖动卡片或使用左侧箭头调整阅读顺序
          </p>
        </div>
      </template>
    </template>

    <!-- ============ 书库视图 ============ -->
    <template v-else>
      <!-- 筛选栏 -->
      <div class="z-30 mb-6 border border-base rounded-2xl bg-card shadow-sm md:sticky md:top-0">
        <div class="flex flex-wrap items-center gap-2 p-3 sm:p-4">
          <el-input
            v-model="filters.keyword"
            clearable
            placeholder="书名 / 作者 / 文件名"
            class="min-w-0 flex-1 basis-full sm:basis-64"
            :prefix-icon="Search"
            @keyup.enter="searchLibraryNow"
            @clear="searchLibraryNow"
          >
            <template #append>
              <el-button :icon="Search" @click="searchLibraryNow">
                搜索
              </el-button>
            </template>
          </el-input>

          <el-select v-model="filters.format" class="w-32" clearable placeholder="全部格式">
            <el-option
              v-for="option in BOOK_FORMAT_OPTIONS"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>

          <el-select
            v-if="libraries.length"
            v-model="filters.library"
            class="w-40"
            clearable
            placeholder="全部书库"
          >
            <el-option
              v-for="lib in libraries"
              :key="lib.path"
              :label="`${lib.name}（${lib.book_count}）`"
              :value="lib.path"
            />
          </el-select>

          <el-select v-model="filters.reading_state" class="w-32" placeholder="全部状态">
            <el-option
              v-for="option in readingStateOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>

          <el-select v-model="filters.order_by" class="w-32">
            <template #prefix>
              <el-icon><Sort /></el-icon>
            </template>
            <el-option
              v-for="option in orderOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>

          <el-button
            v-if="hasActiveFilters"
            text
            size="small"
            class="sm:ml-auto"
            @click="resetFilters"
          >
            清除筛选
          </el-button>
        </div>
      </div>

      <!-- 书库首屏骨架 -->
      <div
        v-if="booksInitialLoading"
        class="grid grid-cols-2 gap-4 lg:grid-cols-4 md:grid-cols-3 xl:grid-cols-5 sm:gap-5"
      >
        <div v-for="i in 10" :key="i" class="overflow-hidden border border-base rounded-2xl bg-card shadow-sm">
          <div class="aspect-[2/3] w-full animate-pulse from-input to-strong/60 bg-gradient-to-br" />
          <div class="p-3 space-y-2">
            <div class="h-4 w-full animate-pulse rounded bg-input" />
            <div class="h-3 w-2/3 animate-pulse rounded bg-input" />
          </div>
        </div>
      </div>

      <!-- 书库加载失败 -->
      <div
        v-else-if="booksError && !books.length"
        class="flex flex-col items-center border border-base rounded-2xl from-card to-page bg-gradient-to-b px-6 py-16 text-center"
      >
        <h3 class="mb-2 text-lg text-main font-semibold">
          书籍加载失败
        </h3>
        <p class="mb-6 text-sm text-muted">
          请确认后端服务可用后重试
        </p>
        <el-button :icon="Refresh" @click="loadBooks(true)">
          重试
        </el-button>
      </div>

      <!-- 空书库 -->
      <div
        v-else-if="!books.length"
        class="flex flex-col items-center border border-base rounded-2xl from-card to-page bg-gradient-to-b px-6 py-16 text-center"
      >
        <div class="mb-5 h-20 w-20 flex items-center justify-center rounded-2xl bg-primary/10 text-primary shadow-inner">
          <div i-carbon-catalog class="h-9 w-9" />
        </div>
        <h3 class="mb-2 text-lg text-main font-semibold">
          {{ hasActiveFilters ? '没有找到相关书籍' : '书库中还没有书籍' }}
        </h3>
        <p class="mb-6 max-w-md text-sm text-muted">
          {{ hasActiveFilters
            ? '尝试切换筛选条件或更换关键词'
            : '在系统设置中配置 book_library 路径后点击「导入全部」，或直接上传 EPUB / PDF / MOBI / AZW3 等格式的书籍。' }}
        </p>
        <div class="flex flex-wrap items-center justify-center gap-2">
          <el-button v-if="hasActiveFilters" :icon="Refresh" @click="resetFilters">
            清空筛选
          </el-button>
          <template v-else>
            <el-button :icon="FolderOpened" @click="router.push('/policy')">
              配置书库
            </el-button>
            <el-button :icon="Upload" :loading="uploading" @click="triggerUpload">
              上传书籍
            </el-button>
            <el-button type="primary" :icon="FolderOpened" :loading="importingAll || loadAllPending" @click="importAll">
              导入全部
            </el-button>
          </template>
        </div>
      </div>

      <!-- 书籍网格 -->
      <template v-else>
        <div class="grid grid-cols-2 gap-4 lg:grid-cols-4 md:grid-cols-3 xl:grid-cols-5 sm:gap-5">
          <BookCard
            v-for="book in books"
            :key="book.id"
            :book="book"
            :queues="queues"
            @read="readBook"
            @detail="openDetail"
            @add-queue="handleAddToQueue"
            @create-queue="openCreateQueue"
          />
        </div>

        <div v-if="booksHasMore" ref="sentinel" class="py-8 text-center">
          <div v-if="booksLoading" class="inline-flex items-center gap-2 text-xs text-muted">
            <span class="inline-block h-4 w-4 animate-spin border-2 border-primary/30 border-t-primary rounded-full" />
            正在加载更多…
          </div>
          <el-button v-else-if="booksError" size="small" @click="loadBooks(false)">
            加载失败，点击重试
          </el-button>
          <span v-else class="text-xs text-muted">
            继续向下滚动自动加载更多
          </span>
        </div>
        <p v-else class="py-8 text-center text-xs text-muted">
          已显示全部 {{ booksTotal }} 本书籍
        </p>
      </template>
    </template>

    <!-- 队列新建/编辑弹窗 -->
    <BookQueueDialog
      v-model="queueDialogVisible"
      :title="queueDialogMode === 'edit' ? '编辑阅读队列' : '新建阅读队列'"
      :initial-name="editingQueue?.name ?? ''"
      :initial-description="editingQueue?.description ?? ''"
      :loading="queueDialogLoading"
      @submit="onQueueDialogSubmit"
    />

    <!-- 添加书籍到队列弹窗 -->
    <BookAddToQueueDialog
      v-if="activeQueue"
      v-model="showAddBooks"
      :queue="activeQueue"
      :existing-ids="queueExistingIds"
      @added="onQueueAdded"
    />

    <!-- 书籍详情弹窗 -->
    <BookDetailDialog
      v-model="detailVisible"
      :book="selectedBook"
      :queues="queues"
      @saved="onBookSaved"
      @read="readBook"
      @add-queue="handleAddToQueue"
      @create-queue="openCreateQueue"
      @deleted="onBookDeleted"
    />

    <!-- 导入单个路径弹窗 -->
    <el-dialog
      v-model="importPathVisible"
      title="导入书籍"
      width="min(92vw, 520px)"
      destroy-on-close
    >
      <div class="space-y-3">
        <p class="text-sm text-muted">
          输入书籍文件或目录的绝对路径，支持 EPUB、PDF、MOBI、AZW3、AZW、FB2、TXT、CBZ。
        </p>
        <el-input
          v-model="importPath"
          placeholder="例如 /data/books/三体.epub 或 /data/books"
          clearable
          @keyup.enter="importOne"
        />
      </div>
      <template #footer>
        <div class="flex items-center justify-end gap-2">
          <el-button @click="importPathVisible = false">
            取消
          </el-button>
          <el-button type="primary" :loading="importingOne" @click="importOne">
            开始导入
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.book-gradient {
  background-image: linear-gradient(135deg, rgba(var(--c-primary), 1), rgba(var(--c-primary-hover), 1));
}
</style>

<route lang="yaml">
meta:
  layout: default
</route>
