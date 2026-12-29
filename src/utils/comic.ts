import type { Comic } from '~/types'

export interface ComicTagLike {
  ns?: string | null
  name?: string | null
}

export interface ComicTagGroup<T extends ComicTagLike = ComicTagLike> {
  ns: string
  tags: T[]
}

const COMIC_TAG_NS_ORDER = [
  'artist',
  'group',
  'parody',
  'character',
  'female',
  'male',
  'mixed',
  'other',
  'location',
  'reclass',
]

// 按命名空间分组展示漫画标签，过滤语言标签并保持常见 ns 的展示顺序
export function groupComicTags<T extends ComicTagLike>(tags?: readonly T[] | null): ComicTagGroup<T>[] {
  const groups = new Map<string, T[]>()
  const seen = new Map<string, Set<string>>()
  for (const tag of tags ?? []) {
    if (!tag || tag.ns === 'language')
      continue
    const name = tag.name?.trim() ?? ''
    if (!name)
      continue
    const ns = tag.ns?.trim() || 'other'
    const lower = name.toLowerCase()
    let nsSeen = seen.get(ns)
    if (!nsSeen) {
      nsSeen = new Set<string>()
      seen.set(ns, nsSeen)
    }
    if (nsSeen.has(lower))
      continue
    nsSeen.add(lower)
    const list = groups.get(ns) ?? []
    list.push(tag)
    groups.set(ns, list)
  }
  const rank = (ns: string) => {
    const idx = COMIC_TAG_NS_ORDER.indexOf(ns)
    return idx === -1 ? COMIC_TAG_NS_ORDER.length : idx
  }
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([ns, list]) => ({ ns, tags: list }))
}

// 漫画来源的语言代码（ja / zh-cn / en ...）
const LANGUAGE_LABELS: Record<string, string> = {
  'ja': '日语',
  'zh-cn': '简体中文',
  'zh-tw': '繁体中文',
  'zh': '中文',
  'en': '英语',
  'ko': '韩语',
  'es': '西班牙语',
  'fr': '法语',
  'de': '德语',
  'it': '意大利语',
  'pt': '葡萄牙语',
  'ru': '俄语',
}

export function comicLanguageLabel(lang?: string | null): string {
  const key = (lang ?? '').toLowerCase()
  if (!key)
    return ''
  return LANGUAGE_LABELS[key] ?? key.toUpperCase()
}

export function formatFileSize(bytes?: number | null): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0)
    return ''
  if (bytes === 0)
    return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1
  return `${value.toFixed(digits)} ${units[unit]}`
}

export function comicDisplayName(comic?: Partial<Comic> | null): string {
  const name = comic?.name?.trim()
  if (name)
    return name
  return comic?.file_name?.trim() || (comic?.id ? `漫画 #${comic.id}` : '漫画')
}

// 用作刮削关键词：优先标题，其次压包文件名（去掉扩展名）
export function comicSearchKeyword(comic?: Partial<Comic> | null): string {
  const name = comic?.name?.trim()
  if (name)
    return name
  const file = comic?.file_name?.trim()
  if (!file)
    return ''
  const index = file.lastIndexOf('.')
  return index > 0 ? file.slice(0, index) : file
}

// 搜索结果的时间展示
export function formatComicDate(date?: string | null): string {
  if (!date)
    return ''
  const value = date.slice(0, 10)
  if (value.startsWith('0001-01-01'))
    return ''
  return value
}

export function fileNameOf(path?: string | null): string {
  if (!path)
    return ''
  const parts = path.split(/[/\\]/)
  return parts[parts.length - 1] || path
}

// 漫画分类展示名：取库根目录名，未知时显示未分类
export function comicLibraryName(libraryPath?: string | null): string {
  return fileNameOf(libraryPath) || '未分类'
}

// comic:load 事件的 message 是 ComicScanResult 的 JSON，转换为可读摘要
export function comicScanMessage(message?: string | null): string {
  if (!message)
    return ''
  try {
    const result = JSON.parse(message) as {
      total?: number
      created?: number
      updated?: number
      skipped?: number
      failed?: number
      deleted?: number
    }
    if (typeof result?.total === 'number') {
      const parts = [`共 ${result.total} 个`]
      if (result.created)
        parts.push(`新建 ${result.created}`)
      if (result.updated)
        parts.push(`更新 ${result.updated}`)
      if (result.skipped)
        parts.push(`跳过 ${result.skipped}`)
      if (result.deleted)
        parts.push(`删除 ${result.deleted}`)
      if (result.failed)
        parts.push(`失败 ${result.failed}`)
      return parts.join('，')
    }
  }
  catch {}
  return message
}
