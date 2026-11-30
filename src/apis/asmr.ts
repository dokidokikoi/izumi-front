import type {
  Asmr,
  AsmrListReq,
  AsmrListResponse,
  LibraryListData,
  SystemPolicy,
} from '~/types'
import request from '~/utils/request'
import { policyApi } from './game'

export const asmrApi = {
  search(data: Partial<AsmrListReq>) {
    return request.post<AsmrListResponse>('/asmr/search', data, { timeout: 30000 })
  },
  get(id: number) {
    return request.get<Asmr>(`/asmr/${id}`, { timeout: 30000 })
  },
  // 同步执行：后端会联网抓取 DLsite 与 asmr.one，可能耗时数十秒
  load(path: string) {
    return request.post<null>('/asmr/load', { path }, { timeout: 180000 })
  },
  // 后台任务：扫描策略中的 asmr_library 一级子目录
  loadAll() {
    return request.post<null>('/asmr/loadAll', undefined, { timeout: 120000 })
  },
}

// 构造 ASMR 文件流 URL（供 <audio> / fetch 字幕使用）
export function asmrFileUrl(workId: number, relativePath: string) {
  const base = (import.meta.env.VITE_API_BASE || '/api').replace(/\/+$/, '')
  return `${base}/asmr/work/${workId}/file?path=${encodeURIComponent(relativePath)}`
}

export const asmrLibraryApi = {
  // 使用 params 让 axios 正确编码含空格/中文/& 的路径
  ls(path: string) {
    return request.get<LibraryListData>('/library', {
      params: { path, only_no_scrap: false },
    })
  },
}

// 读取 system 策略中的 ASMR 库根目录
export async function getAsmrLibraryRoots(): Promise<string[]> {
  try {
    const res = await policyApi.get()
    const raw = res.data?.system
    if (!raw)
      return []
    const sys = JSON.parse(raw) as SystemPolicy
    if (!Array.isArray(sys.asmr_library))
      return []
    return [...new Set(
      sys.asmr_library
        .filter((p): p is string => typeof p === 'string')
        .map(p => p.trim())
        .filter(Boolean),
    )]
  }
  catch {
    return []
  }
}
