import type { Link } from '~/types'
import { describe, expect, it } from 'vitest'
import { resolveGameScrapeLinks, resolveGameScrapeTarget } from '~/utils/gameScrape'

describe('resolveGameScrapeTarget', () => {
  it('resolves supported game related links', () => {
    expect(resolveGameScrapeTarget('https://bangumi.tv/subject/12345')).toMatchObject({
      scraper: 'bangumi',
      url: 'https://api.bgm.tv/v0/subjects/12345',
    })
    expect(resolveGameScrapeTarget('https://bgm.tv/subject/12345/')).toMatchObject({
      scraper: 'bangumi',
      url: 'https://api.bgm.tv/v0/subjects/12345',
    })
    expect(resolveGameScrapeTarget('https://vndb.org/v123')).toMatchObject({
      scraper: 'vndb',
      url: 'v123',
    })
    expect(resolveGameScrapeTarget('https://www.dlsite.com/maniax/work/=/product_id/RJ123456.html')).toMatchObject({
      scraper: 'dlsite',
      url: 'https://www.dlsite.com/maniax/work/=/product_id/RJ123456.html',
    })
    expect(resolveGameScrapeTarget('https://www.getchu.com/soft.phtml?id=123456')).toMatchObject({
      scraper: 'getchu',
      label: 'Getchu',
    })
    expect(resolveGameScrapeTarget('https://ggbases.dlgal.com/view.so?id=120270')).toMatchObject({
      scraper: 'ggbases',
    })
    expect(resolveGameScrapeTarget('https://2dfan.com/subjects/9876')).toMatchObject({
      scraper: '2dfan',
      url: 'https://2dfan.com/subjects/9876',
    })
  })

  it('ignores unsupported or incomplete links', () => {
    expect(resolveGameScrapeTarget('https://example.com/game')).toBeNull()
    expect(resolveGameScrapeTarget('https://www.getchu.com/soft.phtml')).toBeNull()
    expect(resolveGameScrapeTarget('https://vndb.org/')).toBeNull()
    expect(resolveGameScrapeTarget('')).toBeNull()
    expect(resolveGameScrapeTarget(null)).toBeNull()
  })
})

describe('resolveGameScrapeLinks', () => {
  it('keeps original link info and deduplicates same target', () => {
    const links: Link[] = [
      { name: 'Bangumi 来源', url: 'https://bangumi.tv/subject/1', type: 'source' },
      { name: '官网', url: 'https://example.com', type: 'official' },
      { name: '重复链接', url: 'https://bgm.tv/subject/1', type: 'source' },
      { name: 'VNDB', url: 'https://vndb.org/v2', type: 'source' },
    ]
    const targets = resolveGameScrapeLinks(links)
    expect(targets).toHaveLength(2)
    expect(targets[0]).toMatchObject({
      scraper: 'bangumi',
      label: 'Bangumi',
      key: 'bangumi:https://api.bgm.tv/v0/subjects/1',
    })
    expect(targets[0]!.link.url).toBe('https://bangumi.tv/subject/1')
    expect(targets[1]).toMatchObject({ scraper: 'vndb', url: 'v2' })
  })
})
