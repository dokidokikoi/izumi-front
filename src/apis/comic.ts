import type {
  Comic,
  ComicLibrariesResponse,
  ComicListReq,
  ComicListResponse,
  ComicPagesResponse,
  ComicScraperItem,
  ComicScraperMergeReq,
  ComicUpdateReq,
  ScraperDetailReq,
  ScraperGetRespItem,
  ScraperSearchReq,
  SystemPolicy,
} from '~/types'
import request from '~/utils/request'
import { policyApi } from './game'

function apiBase() {
  return (import.meta.env.VITE_API_BASE || '/api').replace(/\/+$/, '')
}

export const comicApi = {
  search(data: Partial<ComicListReq>) {
    return request.post<ComicListResponse>('/comic/search', data)
  },
  // 漫画库大分类（每个 manga_library 根目录为一个分类）
  libraries() {
    return request.get<ComicLibrariesResponse>('/comic/libraries')
  },
  get(id: number) {
    return request.get<Comic>(`/comic/detail/${id}`)
  },
  update(id: number, data: ComicUpdateReq) {
    return request.patch<Comic>(`/comic/detail/${id}`, data)
  },
  // 后台任务：扫描系统策略中的 manga_library
  loadAll() {
    return request.post<{ task_id: number, total: number }>('/comic/load/all', undefined, { timeout: 120000 })
  },
  // 后台任务：导入指定路径（压缩包或目录）
  load(path: string) {
    return request.post<{ task_id: number, total: number }>('/comic/load', { path }, { timeout: 120000 })
  },
  // 搜索刮削源：返回 request_id，结果通过 WebSocket comic:search 通知
  scraperSearch(data: Partial<ScraperSearchReq>) {
    return request.post<string>('/comic/scraper', data)
  },
  // 搜索结果为 { "来源 - 关键词 - 页码": SearchItem[] }；详情刮削结果为 ComicScraperItem[]
  scraperGet(requestId: string) {
    return request.get<Record<string, ScraperGetRespItem[]> | ComicScraperItem[]>(
      '/comic/scraper',
      { params: { request_id: requestId } },
    )
  },
  // 后台任务：详情刮削，结果通过 WebSocket comic:detail 通知
  scraperScrape(data: ScraperDetailReq) {
    return request.post<string>('/comic/scraper/scrape', data)
  },
  // 后台任务：抓取详情并按 objs 顺序合并写入，第一项为基准源
  scraperMerge(data: ComicScraperMergeReq) {
    return request.post<{ task_id: number }>('/comic/scraper/merge', data)
  },
  // 阅读：页面列表 + 阅读进度
  pages(id: number) {
    return request.get<ComicPagesResponse>(`/comic/read/${id}/pages`)
  },
  updateProgress(id: number, page: number) {
    return request.patch<Comic>(`/comic/read/${id}/progress`, { page })
  },
}

// 扫描时生成的封面（未刮削也可用）
export function comicCoverUrl(id: number) {
  return `${apiBase()}/comic/read/${id}/cover`
}

export function comicPageUrl(id: number, index: number) {
  return `${apiBase()}/comic/read/${id}/page/${index}`
}

export function comicDownloadUrl(id: number) {
  return `${apiBase()}/comic/read/${id}/download`
}

// 用于 beforeunload 时以 keepalive 方式保存进度
export function comicProgressUrl(id: number) {
  return `${apiBase()}/comic/read/${id}/progress`
}

// 读取 system 策略中的漫画库根目录
export async function getComicLibraryRoots(): Promise<string[]> {
  try {
    const res = await policyApi.get()
    const raw = res.data?.system
    if (!raw)
      return []
    const sys = JSON.parse(raw) as SystemPolicy
    if (!Array.isArray(sys.manga_library))
      return []
    return [...new Set(
      sys.manga_library
        .filter((p): p is string => typeof p === 'string')
        .map(p => p.trim())
        .filter(Boolean),
    )]
  }
  catch {
    return []
  }
}
