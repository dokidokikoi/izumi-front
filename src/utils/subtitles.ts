export type SubtitleFormat = 'vtt' | 'srt' | 'ass' | 'lrc'

export interface SubtitleCue {
  start: number
  end: number
  text: string
}

export function parseSubtitles(content: string, format: SubtitleFormat): SubtitleCue[] {
  if (!content?.trim())
    return []
  if (format === 'ass')
    return parseAss(content)
  if (format === 'lrc')
    return parseLrc(content)
  return parseTimedBlocks(content)
}

// 解析 VTT / SRT：以空行分块，时间行形如 00:00:01.000 --> 00:00:04.000
function parseTimedBlocks(content: string): SubtitleCue[] {
  const normalized = content.replace(/\r\n?/g, '\n')
  const blocks = normalized.split(/\n{2,}/)
  const cues: SubtitleCue[] = []

  for (const block of blocks) {
    const lines = block.split('\n').map(line => line.trim()).filter(Boolean)
    if (!lines.length)
      continue
    const timeIndex = lines.findIndex(line => line.includes('-->'))
    if (timeIndex < 0)
      continue

    const [startRaw, endRaw] = lines[timeIndex]
      .split('-->')
      .map(part => part.trim().split(/\s+/)[0])
    const start = parseTimestamp(startRaw)
    const end = parseTimestamp(endRaw)
    if (start == null || end == null || end <= start)
      continue

    const text = cleanCueText(lines.slice(timeIndex + 1).join('\n'))
    if (text)
      cues.push({ start, end, text })
  }

  return cues.sort((a, b) => a.start - b.start)
}

// 解析 ASS/SSA 的 Dialogue 行
function parseAss(content: string): SubtitleCue[] {
  const lines = content.replace(/\r\n?/g, '\n').split('\n')
  const cues: SubtitleCue[] = []

  for (const line of lines) {
    if (!line.toLowerCase().startsWith('dialogue:'))
      continue
    const body = line.slice(line.indexOf(':') + 1)
    const parts = body.split(',')
    if (parts.length < 10)
      continue

    const start = parseTimestamp(parts[1]?.trim())
    const end = parseTimestamp(parts[2]?.trim())
    if (start == null || end == null || end <= start)
      continue

    const text = parts.slice(9).join(',').replace(/\{[^}]*\}/g, '').replace(/\\N/gi, '\n').replace(/\\n/gi, '\n').trim()
    if (text)
      cues.push({ start, end, text })
  }

  return cues.sort((a, b) => a.start - b.start)
}

// 解析 LRC：支持 BOM、元数据标签、一行多时间戳、增强型 <mm:ss.xx> 标签与 offset
function parseLrc(content: string): SubtitleCue[] {
  const lines = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')

  let offset = 0
  const entries: Array<{ start: number, text: string }> = []
  const timeTag = /\[\s*(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\s*\]/g
  const metaTag = /^\[([a-z#]+):(.*)\]$/i

  for (const raw of lines) {
    const line = raw.trim()
    if (!line)
      continue

    // [ti:] [ar:] [offset:] 等元数据标签
    const meta = line.match(metaTag)
    if (meta && !/^\d/.test(meta[1] ?? '')) {
      if (meta[1]?.toLowerCase() === 'offset') {
        const value = Number(meta[2]?.trim())
        if (Number.isFinite(value))
          offset = value
      }
      continue
    }

    const starts: number[] = []
    let cursor = 0
    for (const match of line.matchAll(timeTag)) {
      if (match.index !== cursor)
        break
      const [, minutes, seconds, fraction] = match
      const millis = fraction ? Number(fraction.padEnd(3, '0')) : 0
      starts.push(Number(minutes) * 60 + Number(seconds) + millis / 1000)
      cursor = match.index + match[0].length
    }
    if (!starts.length)
      continue

    // 去掉增强型 LRC 的逐字时间标签
    const text = cleanCueText(line.slice(cursor).replace(/<[^>]*>/g, ''))
    if (!text)
      continue

    for (const start of starts)
      entries.push({ start, text })
  }

  // 同一时间戳可能有多条文本（双语/重复行），合并为一条
  const offsetSeconds = offset / 1000
  const grouped = new Map<number, string[]>()
  for (const entry of entries) {
    const start = Math.max(0, Math.round((entry.start - offsetSeconds) * 1000) / 1000)
    const texts = grouped.get(start) ?? []
    if (!texts.includes(entry.text))
      texts.push(entry.text)
    grouped.set(start, texts)
  }

  const sortedStarts = [...grouped.keys()].sort((a, b) => a - b)
  return sortedStarts.map((start, index) => ({
    start,
    end: index < sortedStarts.length - 1
      ? sortedStarts[index + 1]!
      : Number.POSITIVE_INFINITY,
    text: grouped.get(start)!.join('\n'),
  }))
}

// 支持 h:mm:ss.ccc / mm:ss.ccc / mm:ss,ccc
function parseTimestamp(value?: string | null): number | null {
  if (!value)
    return null
  const match = value.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/)
  if (!match)
    return null
  const [, hours, minutes, seconds, fraction] = match
  const millis = fraction ? Number(fraction.padEnd(3, '0')) : 0
  return Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds) + millis / 1000
}

function cleanCueText(text: string): string {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, entity: string) => {
      const map: Record<string, string> = {
        'amp': '&',
        'lt': '<',
        'gt': '>',
        'quot': '"',
        '#39': '\'',
        'nbsp': ' ',
      }
      return map[entity] ?? ''
    })
    .trim()
}

// 二分查找当前时间对应的字幕行
export function findActiveCueIndex(cues: SubtitleCue[], time: number): number {
  let low = 0
  let high = cues.length - 1
  let found = -1
  while (low <= high) {
    const mid = (low + high) >> 1
    if (cues[mid].start <= time) {
      found = mid
      low = mid + 1
    }
    else {
      high = mid - 1
    }
  }
  if (found >= 0 && time < cues[found].end)
    return found
  return -1
}
