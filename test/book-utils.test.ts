import { beforeEach, describe, expect, it } from 'vitest'
import {
  bookDisplayName,
  bookFormatLabel,
  bookFormatOf,
  bookProgress,
  bookReadActionLabel,
  bookScanMessage,
  bookStatus,
  bookStatusLabel,
  consumeBooksReturnScroll,
  flattenToc,
  getBooksReturnPath,
  isBookFinished,
  isSupportedBookFile,
  pdfPageFromProgress,
  pdfProgressFromPage,
  pickDefaultQueue,
  saveBooksReturnState,
  sortBookQueues,
} from '~/utils/book'

describe('book format helpers', () => {
  it('detects formats and supported files', () => {
    expect(bookFormatOf('a.epub')).toBe('epub')
    expect(bookFormatOf('b.PDF')).toBe('pdf')
    expect(bookFormatOf('c.azw3')).toBe('azw3')
    expect(bookFormatOf('d.mobi')).toBe('mobi')
    expect(bookFormatOf('e.fb2.zip')).toBe('fb2')
    expect(bookFormatLabel('azw3')).toBe('AZW3')
    expect(bookFormatLabel('unknown')).toBe('UNKNOWN')
    expect(isSupportedBookFile('a.epub')).toBe(true)
    expect(isSupportedBookFile('a.pdf')).toBe(true)
    expect(isSupportedBookFile('a.mobi')).toBe(true)
    expect(isSupportedBookFile('a.azw3')).toBe(true)
    expect(isSupportedBookFile('a.fb2.zip')).toBe(true)
    expect(isSupportedBookFile('a.docx')).toBe(false)
  })

  it('falls back to file name when title is missing', () => {
    expect(bookDisplayName({ id: 1, title: '三体', file_name: 'santi.epub' })).toBe('三体')
    expect(bookDisplayName({ id: 1, title: '  ', file_name: 'santi.epub' })).toBe('santi.epub')
    expect(bookDisplayName({ id: 3 })).toBe('书籍 #3')
    expect(bookDisplayName(null)).toBe('未命名书籍')
  })
})

describe('book progress helpers', () => {
  it('clamps progress and derives status', () => {
    expect(bookProgress({ progress: 120 })).toBe(100)
    expect(bookProgress({ progress: -5 })).toBe(0)
    expect(bookProgress({ progress: Number.NaN })).toBe(0)
    expect(isBookFinished({ progress: 99.5 })).toBe(true)
    expect(bookStatus({ progress: 0 })).toBe('unread')
    expect(bookStatus({ progress: 30, last_read_at: '2026-01-01' })).toBe('reading')
    expect(bookStatus({ progress: 100 })).toBe('finished')
    expect(bookStatusLabel({ progress: 42, last_read_at: '2026-01-01' })).toBe('阅读中 42%')
    expect(bookReadActionLabel({ progress: 0 })).toBe('开始阅读')
    expect(bookReadActionLabel({ progress: 20, last_read_at: '2026-01-01' })).toBe('继续阅读')
    expect(bookReadActionLabel({ progress: 100 })).toBe('重新阅读')
  })

  it('maps pdf pages and progress both ways', () => {
    expect(pdfPageFromProgress(0, 200)).toBe(1)
    expect(pdfPageFromProgress(100, 200)).toBe(200)
    expect(pdfPageFromProgress(50, 200)).toBe(100)
    expect(pdfPageFromProgress(10, 0)).toBe(1)
    expect(pdfProgressFromPage(1, 200)).toBe(0.5)
    expect(pdfProgressFromPage(100, 200)).toBe(50)
    expect(pdfProgressFromPage(500, 200)).toBe(100)
  })
})

describe('book queue helpers', () => {
  const base = {
    description: '',
    sort: 0,
    item_count: 0,
    created_at: '',
    updated_at: '',
  }

  it('sorts default queue first and picks it by default', () => {
    const queues = [
      { ...base, id: 2, name: '书单', is_default: false, sort: 1 },
      { ...base, id: 1, name: '待阅读', is_default: true, sort: 2 },
      { ...base, id: 3, name: '另一个', is_default: false, sort: 0 },
    ]
    const sorted = sortBookQueues(queues)
    expect(sorted.map(q => q.id)).toEqual([1, 3, 2])
    expect(pickDefaultQueue(queues)?.name).toBe('待阅读')
    expect(pickDefaultQueue([])).toBeNull()
  })
})

describe('books return state helpers', () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  it('restores saved path and scroll position for the matching route', () => {
    saveBooksReturnState({ path: '/books?queue=3', scrollTop: 420.7 })
    expect(getBooksReturnPath()).toBe('/books?queue=3')
    expect(consumeBooksReturnScroll('/books?queue=3')).toBe(420.7)
    // 取出后清理，避免下次进入误恢复
    expect(getBooksReturnPath()).toBe('/books')
    expect(consumeBooksReturnScroll('/books?queue=3')).toBe(0)
  })

  it('ignores state saved for another route', () => {
    saveBooksReturnState({ path: '/books?view=library', scrollTop: 120 })
    expect(consumeBooksReturnScroll('/books?queue=1')).toBe(0)
    expect(getBooksReturnPath()).toBe('/books?view=library')
  })

  it('falls back when stored path is invalid', () => {
    sessionStorage.setItem('izumi:books-return', JSON.stringify({ path: 'https://evil.example', scrollTop: 100, savedAt: Date.now() }))
    expect(getBooksReturnPath()).toBe('/books')
    expect(getBooksReturnPath('/custom')).toBe('/custom')
  })
})

describe('book reader helpers', () => {
  it('flattens nested toc with depth', () => {
    const flat = flattenToc([
      { label: '第一章', href: 'ch1.xhtml' },
      {
        label: '第二章',
        href: 'ch2.xhtml',
        subitems: [
          { label: '2.1', href: 'ch2-1.xhtml' },
          { label: '', href: '' },
        ],
      },
    ])
    expect(flat).toEqual([
      { label: '第一章', href: 'ch1.xhtml', depth: 0 },
      { label: '第二章', href: 'ch2.xhtml', depth: 0 },
      { label: '2.1', href: 'ch2-1.xhtml', depth: 1 },
    ])
  })

  it('formats scan result json', () => {
    expect(bookScanMessage('{"total":6,"created":3,"updated":1,"skipped":2,"failed":0}'))
      .toBe('共 6 本，新增 3，更新 1，跳过 2')
    expect(bookScanMessage('boom')).toBe('boom')
    expect(bookScanMessage('')).toBe('')
  })
})
