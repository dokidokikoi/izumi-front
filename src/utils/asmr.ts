import type { Component } from 'vue'
import type { SubtitleFormat } from './subtitles'
import type { Asmr, AsmrFileEntity, AsmrStaffVo, AsmrWork, Link } from '~/types'
import { workEnum } from '~/config/enum'
import { linkTypeEnum, linkTypeOrder, linkTypeVisual, normalizeLinkType } from '~/config/link'

export const DEFAULT_ASMR_ORDER = 'id desc'

export const ASMR_ORDER_OPTIONS = [
  { label: '最新导入', value: 'id desc' },
  { label: '最早导入', value: 'id asc' },
  { label: '随机排序', value: 'random' },
] as const

// 优先取已入库（有本地路径）的版本，其次第一个版本
export function pickPrimaryWork(works?: AsmrWork[] | null): AsmrWork | null {
  if (!works?.length)
    return null
  return works.find(w => w.path) ?? works[0] ?? null
}

// 卡片/详情标题：work 标题 → 社团名 → 作品 #id
export function asmrTitle(asmr: Partial<Asmr> | null | undefined, work?: AsmrWork | null): string {
  const picked = work ?? pickPrimaryWork(asmr?.works)
  return picked?.title?.trim()
    || asmr?.brand?.name?.trim()
    || (asmr?.id ? `作品 #${asmr.id}` : 'ASMR 作品')
}

export function languageLabel(lang?: string | null): string {
  const key = (lang ?? '').toLowerCase()
  const labels: Record<string, string> = {
    'ja': '日语',
    'zh-cn': '简体中文',
    'zh-tw': '繁体中文',
    'zh': '中文',
    'en': '英语',
    'ko': '韩语',
  }
  return labels[key] ?? (lang ? lang.toUpperCase() : '未知语言')
}

// 销量只在后端返回 works 时有意义；无数据时返回 null 而不是 0
export function sumSales(works?: AsmrWork[] | null): number | null {
  if (!works?.length)
    return null
  let total = 0
  let hasValue = false
  for (const work of works) {
    if (typeof work.sale_cnt === 'number') {
      hasValue = true
      total += work.sale_cnt
    }
  }
  return hasValue ? total : null
}

export function cvNames(staff?: AsmrStaffVo[] | null): string[] {
  if (!staff?.length)
    return []
  const names = new Set<string>()
  for (const person of staff) {
    if (!person.name)
      continue
    if (person.relation?.some(rel => rel?.toLowerCase() === 'cv'))
      names.add(person.name)
  }
  return [...names]
}

export interface StaffGroup {
  key: string
  label: string
  names: string[]
}

// 按 workEnum 顺序分组，未知 relation 归入「其他」
export function groupStaff(staff?: AsmrStaffVo[] | null): StaffGroup[] {
  if (!staff?.length)
    return []

  const relationOrder = ['writer', 'painter', 'cv', 'music']
  const grouped = new Map<string, Set<string>>()

  for (const person of staff) {
    if (!person.name)
      continue
    const relations = person.relation?.length ? person.relation : ['unknown']
    for (const rel of relations) {
      const key = rel || 'unknown'
      if (!grouped.has(key))
        grouped.set(key, new Set())
      grouped.get(key)!.add(person.name)
    }
  }

  const groups: StaffGroup[] = []
  for (const key of relationOrder) {
    const names = grouped.get(key)
    if (names?.size)
      groups.push({ key, label: workEnum[key] ?? key, names: [...names] })
  }
  for (const [key, names] of grouped) {
    if (relationOrder.includes(key) || !names.size)
      continue
    groups.push({
      key,
      label: key === 'unknown' ? '其他' : (workEnum[key] ?? '其他'),
      names: [...names],
    })
  }
  return groups
}

export function formatPrice(price?: number | null, currency?: string | null): string {
  if (price == null)
    return ''
  if (price <= 0)
    return '免费'
  const cur = (currency ?? '').toUpperCase()
  const symbols: Record<string, string> = {
    JPY: '¥',
    CNY: '¥',
    RMB: '¥',
    USD: '$',
    EUR: '€',
  }
  const amount = price.toLocaleString('zh-CN')
  return symbols[cur] ? `${symbols[cur]}${amount}` : `${amount}${cur ? ` ${cur}` : ''}`
}

export function formatDuration(seconds?: number | null): string {
  if (!seconds || seconds <= 0)
    return ''
  const total = Math.round(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  if (hours > 0)
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  return `${minutes}:${String(secs).padStart(2, '0')}`
}

export function formatSaleCount(value?: number | null): string {
  if (value == null || value <= 0)
    return ''
  if (value >= 10000)
    return `${(value / 10000).toFixed(1)}万`
  return String(value)
}

export function formatDate(date?: string | null): string {
  if (!date)
    return ''
  const value = date.slice(0, 10)
  if (value.startsWith('0001-01-01'))
    return ''
  return value
}

export function isAdult(ageCategory?: string | null): boolean {
  return (ageCategory ?? '').toLowerCase() === 'adult'
}

export function isAudioType(type?: string | null): boolean {
  const key = (type ?? '').toLowerCase()
  return key === 'aduio' || key === 'audio'
}

export function asmrFileTypeLabel(type?: string | null): string {
  switch ((type ?? '').toLowerCase()) {
    case 'folder':
      return '文件夹'
    case 'image':
      return '图片'
    case 'aduio':
    case 'audio':
      return '音频'
    case 'video':
      return '视频'
    case 'subtitle':
      return '字幕'
    default:
      return '文件'
  }
}

export interface FileTypeCount {
  audio: number
  image: number
  video: number
  subtitle: number
  total: number
}

export function countFileTypes(nodes?: AsmrFileEntity[] | null): FileTypeCount {
  const result: FileTypeCount = { audio: 0, image: 0, video: 0, subtitle: 0, total: 0 }
  if (!nodes?.length)
    return result

  const walk = (items: AsmrFileEntity[]) => {
    for (const item of items) {
      if (item.type === 'folder') {
        if (item.children?.length)
          walk(item.children)
        continue
      }
      result.total++
      if (isAudioType(item.type))
        result.audio++
      else if (item.type === 'image')
        result.image++
      else if (item.type === 'video')
        result.video++
      else if (item.type === 'subtitle')
        result.subtitle++
    }
  }
  walk(nodes)
  return result
}

export interface AsmrTrackSubtitle {
  name: string
  path: string
  format: SubtitleFormat
}

export interface AsmrTrack {
  name: string
  path: string
  subtitle: AsmrTrackSubtitle | null
}

const SUBTITLE_PREFERENCE: Record<SubtitleFormat, number> = { vtt: 0, srt: 1, ass: 2, lrc: 3 }

function subtitleFormatOf(name: string): SubtitleFormat | null {
  const ext = name.slice(name.lastIndexOf('.')).toLowerCase()
  if (ext === '.vtt')
    return 'vtt'
  if (ext === '.srt')
    return 'srt'
  if (ext === '.ass' || ext === '.ssa')
    return 'ass'
  if (ext === '.lrc')
    return 'lrc'
  return null
}

function stripExtension(name: string) {
  const index = name.lastIndexOf('.')
  return index > 0 ? name.slice(0, index) : name
}

// 从文件树构建播放列表，并把同目录（或同名）的字幕关联到音轨
export function buildTracks(nodes?: AsmrFileEntity[] | null): AsmrTrack[] {
  interface FileRef {
    segments: string[]
    node: AsmrFileEntity
  }

  const files: FileRef[] = []
  const walk = (items: AsmrFileEntity[], prefix: string[]) => {
    for (const node of items) {
      if (node.type === 'folder') {
        if (node.children?.length)
          walk(node.children, [...prefix, node.name])
        continue
      }
      files.push({ segments: [...prefix, node.name], node })
    }
  }
  walk(nodes ?? [], [])

  const audios = files.filter(file => isAudioType(file.node.type))
  // 兼容旧文件树中 .lrc 等字幕未被标记为 subtitle 的情况，按扩展名兜底识别
  const subtitles = files
    .filter(file => file.node.type === 'subtitle' || subtitleFormatOf(file.node.name) != null)
    .map(file => ({ ...file, format: subtitleFormatOf(file.node.name) }))
    .filter((file): file is FileRef & { format: SubtitleFormat } => !!file.format)

  return audios.map((audio) => {
    const audioName = audio.segments[audio.segments.length - 1]
    const dir = audio.segments.slice(0, -1).join('/')

    const matches = (subtitle: FileRef) => {
      const name = subtitle.segments[subtitle.segments.length - 1]
      return name.startsWith(`${audioName}.`) || stripExtension(name) === stripExtension(audioName)
    }

    let candidates = subtitles.filter(subtitle => (
      subtitle.segments.slice(0, -1).join('/') === dir && matches(subtitle)
    ))
    // 字幕可能集中放在其他目录，退回全树同名匹配
    if (!candidates.length)
      candidates = subtitles.filter(matches)

    candidates.sort((a, b) => SUBTITLE_PREFERENCE[a.format] - SUBTITLE_PREFERENCE[b.format])
    const subtitle = candidates[0]

    return {
      name: audioName,
      path: audio.segments.join('/'),
      subtitle: subtitle
        ? {
            name: subtitle.segments[subtitle.segments.length - 1],
            path: subtitle.segments.join('/'),
            format: subtitle.format,
          }
        : null,
    }
  })
}

// 复刻后端 Load 的目录名解析：最后一段按空格切分，取 token[0]；≥2 段时取 token[1]
export function extractWorkIdFromPath(path: string): string {
  const segment = path.replace(/\/+$/, '').split('/').pop() ?? ''
  const tokens = segment.trim().split(' ')
  return (tokens.length > 1 ? tokens[1] : tokens[0]) || ''
}

export function looksLikeWorkId(id?: string | null): boolean {
  return /^RJ\d{5,10}$/i.test((id ?? '').trim())
}

export interface AsmrLinkItem {
  name: string
  url: string
  label: string
  icon: Component
  iconBg: string
}

// 去重并按 linkTypeOrder 排序，附带展示用的图标/颜色
export function buildLinkItems(links?: Link[] | null): AsmrLinkItem[] {
  if (!links?.length)
    return []

  const seen = new Set<string>()
  const items: Array<AsmrLinkItem & { order: number }> = []
  for (const link of links) {
    if (!link?.url?.trim() || seen.has(link.url))
      continue
    seen.add(link.url)
    const key = normalizeLinkType(link.type)
    const visual = linkTypeVisual[key]
    items.push({
      name: link.name || linkTypeEnum[key] || '链接',
      url: link.url,
      label: linkTypeEnum[key] ?? '链接',
      icon: visual.icon,
      iconBg: visual.iconBg,
      order: linkTypeOrder.indexOf(key),
    })
  }

  return items
    .sort((a, b) => a.order - b.order)
    .map(({ order, ...item }) => item)
}

export function uniqueById<T extends { id: number }>(rows: T[]): T[] {
  const seen = new Set<number>()
  return rows.filter((row) => {
    if (seen.has(row.id))
      return false
    seen.add(row.id)
    return true
  })
}
