import type { Link } from '~/types'

export interface GameScrapeTarget {
  scraper: string
  label: string
  url: string
}

export interface GameScrapeLinkTarget extends GameScrapeTarget {
  link: Link
  key: string
}

export const GAME_SCRAPER_LABELS: Record<string, string> = {
  'bangumi': 'Bangumi',
  'dlsite': 'DLsite',
  'getchu': 'Getchu',
  'ggbases': 'GGBases',
  '2dfan': '2DFan',
  'vndb': 'VNDB',
}

const BANGUMI_RE = /\/(?:v0\/)?subjects?\/(\d+)/i
const VNDB_RE = /^\/(v\d+)/i
const DLSITE_PRODUCT_RE = /\/product_id\/([A-Z]{2}\d+)/i
const TWODFAN_PATH_RE = /^\/(?:subjects|downloads)\/\d+/i

function hostMatches(host: string, domains: string[]) {
  const h = host.trim().toLowerCase().replace(/^www\./, '')
  return domains.some(d => h === d || h.endsWith(`.${d}`))
}

// 将游戏相关链接解析为支持的刮削源及规范化后的刮削地址。
export function resolveGameScrapeTarget(rawUrl?: string | null): GameScrapeTarget | null {
  let raw = (rawUrl ?? '').trim()
  if (!raw)
    return null
  if (!raw.includes('://'))
    raw = `https://${raw.replace(/^\/+/, '')}`
  let parsed: URL
  try {
    parsed = new URL(raw)
  }
  catch {
    return null
  }
  const host = parsed.hostname
  const path = parsed.pathname
  const make = (scraper: string, url: string): GameScrapeTarget => ({
    scraper,
    label: GAME_SCRAPER_LABELS[scraper] ?? scraper,
    url,
  })

  // Bangumi：刮削接口需要 api.bgm.tv 的 subject 地址
  if (hostMatches(host, ['bangumi.tv', 'bgm.tv', 'api.bgm.tv'])) {
    const match = BANGUMI_RE.exec(path)
    if (match?.[1])
      return make('bangumi', `https://api.bgm.tv/v0/subjects/${match[1]}`)
    return null
  }

  // VNDB：刮削器接收 v123 形式的 ID
  if (hostMatches(host, ['vndb.org'])) {
    const match = VNDB_RE.exec(path)
    if (match?.[1])
      return make('vndb', match[1])
    return null
  }

  // DLsite：规范化到作品详情页
  if (hostMatches(host, ['dlsite.com'])) {
    const match = DLSITE_PRODUCT_RE.exec(path)
    const id = match?.[1] || parsed.searchParams.get('product_id') || ''
    if (!id)
      return null
    return make('dlsite', `https://www.dlsite.com/maniax/work/=/product_id/${id.toUpperCase()}.html`)
  }

  if (hostMatches(host, ['getchu.com'])) {
    const id = parsed.searchParams.get('id')
    if (!id)
      return null
    parsed.protocol = 'https:'
    return make('getchu', parsed.toString())
  }

  if (host.includes('ggbases') && hostMatches(host, ['ggbases.dlgal.com', 'ggbases.com', 'dlgal.com'])) {
    const id = parsed.searchParams.get('id')
    if (!id)
      return null
    parsed.protocol = 'https:'
    return make('ggbases', parsed.toString())
  }

  if (hostMatches(host, ['2dfan.com'])) {
    if (!TWODFAN_PATH_RE.test(path))
      return null
    parsed.protocol = 'https:'
    return make('2dfan', parsed.toString())
  }

  return null
}

export function resolveGameScrapeLinks(links?: readonly Link[] | null): GameScrapeLinkTarget[] {
  const out: GameScrapeLinkTarget[] = []
  const seen = new Set<string>()
  for (const link of links ?? []) {
    if (!link?.url)
      continue
    const target = resolveGameScrapeTarget(link.url)
    if (!target)
      continue
    const key = `${target.scraper}:${target.url}`
    if (seen.has(key))
      continue
    seen.add(key)
    out.push({ ...target, link, key })
  }
  return out
}
