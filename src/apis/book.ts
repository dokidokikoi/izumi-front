import type {
  Book,
  BookLibrariesResponse,
  BookListReq,
  BookListResponse,
  BookProgressReq,
  BookQueue,
  BookQueueDetail,
  BookQueueReq,
  BookQueuesResponse,
  BookScanResult,
  BookUpdateReq,
  SystemPolicy,
} from '~/types'
import request from '~/utils/request'
import { policyApi } from './game'

function apiBase() {
  return (import.meta.env.VITE_API_BASE || '/api').replace(/\/+$/, '')
}

export const bookApi = {
  search(data: Partial<BookListReq>) {
    return request.post<BookListResponse>('/book/search', data)
  },
  get(id: number) {
    return request.get<Book>(`/book/detail/${id}`)
  },
  update(id: number, data: BookUpdateReq) {
    return request.patch<Book>(`/book/detail/${id}`, data)
  },
  remove(id: number) {
    return request.delete(`/book/detail/${id}`)
  },
  // 后台任务：扫描系统策略中的 book_library
  loadAll() {
    return request.post<{ task_id: number, total: number }>('/book/load/all', undefined, { timeout: 120000 })
  },
  // 后台任务：导入指定文件或目录
  load(path: string) {
    return request.post<{ task_id: number, total: number }>('/book/load', { path }, { timeout: 120000 })
  },
  // 上传书籍文件（multipart，字段名 files），同步解析入库
  upload(files: File[], onProgress?: (percent: number) => void) {
    const form = new FormData()
    for (const file of files)
      form.append('files', file)
    return request.post<BookScanResult>('/book/upload', form, {
      timeout: 300000,
      onUploadProgress(event) {
        if (onProgress && event.total)
          onProgress(Math.round((event.loaded / event.total) * 100))
      },
    })
  },
  // 书库大分类（每个 book_library 根目录为一个分类）
  libraries() {
    return request.get<BookLibrariesResponse>('/book/libraries')
  },
  // 阅读进度与定位
  updateProgress(id: number, data: BookProgressReq) {
    return request.patch<Book>(`/book/read/${id}/progress`, data)
  },

  // --- 阅读队列 ---
  queues() {
    return request.get<BookQueuesResponse>('/book/queues')
  },
  createQueue(data: BookQueueReq) {
    return request.post<BookQueue>('/book/queues', data)
  },
  updateQueue(id: number, data: Partial<BookQueueReq>) {
    return request.patch<BookQueue>(`/book/queues/${id}`, data)
  },
  deleteQueue(id: number) {
    return request.delete(`/book/queues/${id}`)
  },
  queueDetail(id: number) {
    return request.get<BookQueueDetail>(`/book/queues/${id}`)
  },
  addQueueBooks(id: number, bookIds: number[]) {
    return request.post<BookQueueDetail>(`/book/queues/${id}/books`, { book_ids: bookIds })
  },
  removeQueueBook(id: number, bookId: number) {
    return request.delete(`/book/queues/${id}/books/${bookId}`)
  },
  reorderQueue(id: number, bookIds: number[]) {
    return request.patch<BookQueueDetail>(`/book/queues/${id}/reorder`, { book_ids: bookIds })
  },
}

export function bookFileUrl(id: number) {
  return `${apiBase()}/book/read/${id}/file`
}

export function bookCoverUrl(id: number) {
  return `${apiBase()}/book/read/${id}/cover`
}

export function bookDownloadUrl(id: number) {
  return `${apiBase()}/book/read/${id}/download`
}

export function bookProgressUrl(id: number) {
  return `${apiBase()}/book/read/${id}/progress`
}

// 读取 system 策略中的书库根目录
export async function getBookLibraryRoots(): Promise<string[]> {
  try {
    const res = await policyApi.get()
    const raw = res.data?.system
    if (!raw)
      return []
    const sys = JSON.parse(raw) as SystemPolicy
    if (!Array.isArray(sys.book_library))
      return []
    return [...new Set(
      sys.book_library
        .filter((p): p is string => typeof p === 'string')
        .map(p => p.trim())
        .filter(Boolean),
    )]
  }
  catch {
    return []
  }
}
