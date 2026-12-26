import type { Book, BookQueue } from '~/types'

// 支持的书籍格式（与后端 internal/book 保持一致）
export const BOOK_SUPPORTED_EXTENSIONS = [
  '.epub',
  '.pdf',
  '.mobi',
  '.azw3',
  '.azw',
  '.fb2',
  '.fbz',
  '.txt',
  '.cbz',
] as const

export const BOOK_ACCEPT = [
  '.epub',
  '.pdf',
  '.mobi',
  '.azw3',
  '.azw',
  '.fb2',
  '.fbz',
  '.fb2.zip',
  '.txt',
  '.cbz',
].join(',')

export const BOOK_FORMAT_OPTIONS = [
  { label: 'EPUB', value: 'epub' },
  { label: 'PDF', value: 'pdf' },
  { label: 'MOBI', value: 'mobi' },
  { label: 'AZW3', value: 'azw3' },
  { label: 'AZW', value: 'azw' },
  { label: 'FB2', value: 'fb2' },
  { label: 'TXT', value: 'txt' },
  { label: 'CBZ', value: 'cbz' },
] as const

const FORMAT_LABELS: Record<string, string> = {
  epub: 'EPUB',
  pdf: 'PDF',
  mobi: 'MOBI',
  azw3: 'AZW3',
  azw: 'AZW',
  fb2: 'FB2',
  fbz: 'FB2',
  txt: 'TXT',
  cbz: 'CBZ',
}

const READER_MODES = new Set(['epub', 'pdf', 'mobi', 'azw3', 'azw', 'fb2', 'fbz', 'txt', 'cbz'])

export function bookFormatOf(fileName?: string | null): string {
  const name = (fileName ?? '').trim().toLowerCase()
  if (!name)
    return ''
  if (name.endsWith('.fb2.zip'))
    return 'fb2'
  const idx = name.lastIndexOf('.')
  if (idx < 0)
    return ''
  const ext = name.slice(idx + 1)
  return ext === 'fbz' ? 'fb2' : ext
}

export function isSupportedBookFile(fileName?: string | null): boolean {
  const name = (fileName ?? '').toLowerCase()
  if (name.endsWith('.fb2.zip'))
    return true
  const format = bookFormatOf(name)
  return !!format && BOOK_SUPPORTED_EXTENSIONS.includes(`.${format}` as any)
}

export function bookFormatLabel(format?: string | null): string {
  const key = (format ?? '').trim().toLowerCase()
  if (!key)
    return 'BOOK'
  return FORMAT_LABELS[key] ?? key.toUpperCase()
}

export function bookFormatBadgeClass(format?: string | null): string {
  switch ((format ?? '').toLowerCase()) {
    case 'epub':
      return 'bg-emerald-500/90 text-white'
    case 'pdf':
      return 'bg-rose-500/90 text-white'
    case 'mobi':
    case 'azw3':
    case 'azw':
      return 'bg-amber-500/90 text-white'
    case 'txt':
      return 'bg-slate-500/90 text-white'
    case 'fb2':
    case 'fbz':
      return 'bg-sky-500/90 text-white'
    default:
      return 'bg-primary/90 text-text'
  }
}

export function bookDisplayName(book?: Partial<Book> | null): string {
  const title = book?.title?.trim()
  if (title)
    return title
  const fileName = book?.file_name?.trim()
  if (fileName)
    return fileName
  if (book?.id != null)
    return `书籍 #${book.id}`
  return '未命名书籍'
}

export function bookAuthorLabel(book?: Partial<Book> | null): string {
  return book?.author?.trim() || '未知作者'
}

export function bookProgress(book?: Partial<Book> | null): number {
  const raw = Number(book?.progress ?? 0)
  if (!Number.isFinite(raw))
    return 0
  return Math.min(100, Math.max(0, raw))
}

export function isBookFinished(book?: Partial<Book> | null): boolean {
  return bookProgress(book) >= 99.5
}

export function isBookStarted(book?: Partial<Book> | null): boolean {
  return !!book?.last_read_at || bookProgress(book) > 0
}

export type BookStatus = 'unread' | 'reading' | 'finished'

export function bookStatus(book?: Partial<Book> | null): BookStatus {
  if (isBookFinished(book))
    return 'finished'
  if (isBookStarted(book))
    return 'reading'
  return 'unread'
}

export function bookStatusLabel(book?: Partial<Book> | null): string {
  switch (bookStatus(book)) {
    case 'finished':
      return '已读完'
    case 'reading':
      return `阅读中 ${Math.round(bookProgress(book))}%`
    default:
      return '未读'
  }
}

export function bookReadActionLabel(book?: Partial<Book> | null): string {
  switch (bookStatus(book)) {
    case 'finished':
      return '重新阅读'
    case 'reading':
      return '继续阅读'
    default:
      return '开始阅读'
  }
}

export function bookCanRead(book?: Partial<Book> | null): boolean {
  const format = (book?.format || bookFormatOf(book?.file_name))?.toLowerCase()
  return READER_MODES.has(format === 'fbz' ? 'fb2' : format)
}

export function bookScanMessage(raw?: string | null): string {
  const text = (raw ?? '').trim()
  if (!text)
    return ''
  try {
    const data = JSON.parse(text) as Partial<Record<'total' | 'created' | 'updated' | 'skipped' | 'failed', number>>
    const total = Number(data.total) || 0
    const created = Number(data.created) || 0
    const updated = Number(data.updated) || 0
    const skipped = Number(data.skipped) || 0
    const failed = Number(data.failed) || 0
    const parts = [`共 ${total} 本`]
    if (created)
      parts.push(`新增 ${created}`)
    if (updated)
      parts.push(`更新 ${updated}`)
    if (skipped)
      parts.push(`跳过 ${skipped}`)
    if (failed)
      parts.push(`失败 ${failed}`)
    return parts.join('，')
  }
  catch {
    return text
  }
}

export function bookQueueDisplayName(queue?: Partial<BookQueue> | null): string {
  return queue?.name?.trim() || '未命名队列'
}

export function sortBookQueues(queues: BookQueue[]): BookQueue[] {
  return [...queues].sort((a, b) => {
    if (a.is_default !== b.is_default)
      return a.is_default ? -1 : 1
    return (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id
  })
}

export function pickDefaultQueue(queues: BookQueue[]): BookQueue | null {
  const sorted = sortBookQueues(queues)
  return sorted.find(q => q.is_default) ?? sorted[0] ?? null
}

// --- 从阅读器返回书籍页时的状态恢复 ---

const BOOKS_RETURN_STORAGE_KEY = 'izumi:books-return'
const BOOKS_RETURN_TTL = 30 * 60 * 1000

export interface BooksReturnState {
  path: string
  scrollTop: number
  savedAt: number
}

function booksReturnStorage(): Storage | null {
  try {
    if (typeof sessionStorage === 'undefined')
      return null
    return sessionStorage
  }
  catch {
    return null
  }
}

export function saveBooksReturnState(state: { path: string, scrollTop: number }) {
  const storage = booksReturnStorage()
  if (!storage)
    return
  try {
    const payload: BooksReturnState = {
      path: state.path,
      scrollTop: Math.max(0, Number(state.scrollTop) || 0),
      savedAt: Date.now(),
    }
    storage.setItem(BOOKS_RETURN_STORAGE_KEY, JSON.stringify(payload))
  }
  catch {}
}

function readBooksReturnState(): BooksReturnState | null {
  const storage = booksReturnStorage()
  if (!storage)
    return null
  try {
    const raw = storage.getItem(BOOKS_RETURN_STORAGE_KEY)
    if (!raw)
      return null
    const parsed = JSON.parse(raw) as Partial<BooksReturnState>
    if (!parsed || typeof parsed.path !== 'string')
      return null
    if (parsed.path !== '/books' && !parsed.path.startsWith('/books?'))
      return null
    const savedAt = Number(parsed.savedAt) || 0
    if (savedAt > 0 && Date.now() - savedAt > BOOKS_RETURN_TTL) {
      storage.removeItem(BOOKS_RETURN_STORAGE_KEY)
      return null
    }
    return {
      path: parsed.path,
      scrollTop: Math.max(0, Number(parsed.scrollTop) || 0),
      savedAt,
    }
  }
  catch {
    return null
  }
}

export function getBooksReturnPath(fallback = '/books'): string {
  return readBooksReturnState()?.path ?? fallback
}

// 仅在返回路径与保存时一致时取出滚动位置，并清理会话状态
export function consumeBooksReturnScroll(path: string): number {
  const state = readBooksReturnState()
  if (!state || state.path !== path)
    return 0
  try {
    booksReturnStorage()?.removeItem(BOOKS_RETURN_STORAGE_KEY)
  }
  catch {}
  return state.scrollTop
}

// --- 阅读器辅助函数 ---

export interface TocLike {
  label?: string
  href?: string
  subitems?: TocLike[] | null
}

export interface FlatTocItem {
  label: string
  href: string
  depth: number
}

export function flattenToc(items?: readonly TocLike[] | null, depth = 0): FlatTocItem[] {
  const out: FlatTocItem[] = []
  for (const item of items ?? []) {
    if (!item)
      continue
    const label = (item.label ?? '').trim()
    const href = item.href ?? ''
    if (label || href)
      out.push({ label: label || '未命名章节', href, depth })
    if (item.subitems?.length)
      out.push(...flattenToc(item.subitems, depth + 1))
  }
  return out
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value))
    return 0
  return Math.min(100, Math.max(0, value))
}

export function pdfPageFromProgress(progress: number, pageCount: number): number {
  if (!Number.isFinite(pageCount) || pageCount <= 0)
    return 1
  const p = clampProgress(progress)
  if (p >= 100)
    return pageCount
  return Math.min(pageCount, Math.max(1, Math.round((p / 100) * pageCount) || 1))
}

export function pdfProgressFromPage(page: number, pageCount: number): number {
  if (!Number.isFinite(pageCount) || pageCount <= 0)
    return 0
  const clamped = Math.min(pageCount, Math.max(1, Math.round(page)))
  return Math.round((clamped / pageCount) * 1000) / 10
}

export function fileNameFromPath(path?: string | null): string {
  const value = (path ?? '').trim()
  if (!value)
    return ''
  const parts = value.split(/[/\\]/)
  return parts[parts.length - 1] || ''
}
