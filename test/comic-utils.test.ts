import { describe, expect, it } from 'vitest'
import {
  comicDisplayName,
  comicLanguageLabel,
  comicScanMessage,
  comicSearchKeyword,
  fileNameOf,
  formatFileSize,
  groupComicTags,
} from '~/utils/comic'

describe('formatFileSize', () => {
  it('formats byte values with sensible units', () => {
    expect(formatFileSize(0)).toBe('0 B')
    expect(formatFileSize(512)).toBe('512 B')
    expect(formatFileSize(12345678)).toBe('11.8 MB')
    expect(formatFileSize(5 * 1024 ** 3)).toBe('5.0 GB')
  })

  it('returns empty string for invalid values', () => {
    expect(formatFileSize(null)).toBe('')
    expect(formatFileSize(Number.NaN)).toBe('')
    expect(formatFileSize(-1)).toBe('')
  })
})

describe('comic helpers', () => {
  it('derives the scrape keyword from name or file name', () => {
    expect(comicSearchKeyword({ name: '标题' })).toBe('标题')
    expect(comicSearchKeyword({ name: '', file_name: 'archive.zip' })).toBe('archive')
    expect(comicSearchKeyword({ name: '', file_name: 'noext' })).toBe('noext')
    expect(comicSearchKeyword(null)).toBe('')
  })

  it('falls back to the file name when the comic has no title', () => {
    expect(comicDisplayName({ id: 3, name: '', file_name: 'a.cbz' })).toBe('a.cbz')
    expect(comicDisplayName({ id: 3 })).toBe('漫画 #3')
  })

  it('labels known languages and passes unknown codes through', () => {
    expect(comicLanguageLabel('zh-cn')).toBe('简体中文')
    expect(comicLanguageLabel('ja')).toBe('日语')
    expect(comicLanguageLabel('xx')).toBe('XX')
    expect(comicLanguageLabel(null)).toBe('')
  })

  it('extracts file names from paths', () => {
    expect(fileNameOf('/a/b/c.zip')).toBe('c.zip')
    expect(fileNameOf('C:\\a\\b.zip')).toBe('b.zip')
    expect(fileNameOf('')).toBe('')
  })

  it('turns scan result json into a readable summary', () => {
    expect(comicScanMessage('{"total":5,"created":3,"updated":1,"skipped":1,"failed":0}'))
      .toBe('共 5 个，新建 3，更新 1，跳过 1')
    expect(comicScanMessage('{"total":2,"created":1,"deleted":2}'))
      .toBe('共 2 个，新建 1，删除 2')
    expect(comicScanMessage('boom')).toBe('boom')
    expect(comicScanMessage('')).toBe('')
  })

  it('groups comic tags by namespace', () => {
    const groups = groupComicTags([
      { ns: 'female', name: 'Big Breasts' },
      { ns: 'artist', name: 'Artist' },
      { ns: 'language', name: 'chinese' },
      { ns: 'female', name: 'big breasts' },
      { ns: 'unknown_ns', name: 'X' },
      { ns: '', name: 'No NS' },
    ])
    expect(groups.map(g => g.ns)).toEqual(['artist', 'female', 'other', 'unknown_ns'])
    expect(groups.find(g => g.ns === 'female')?.tags.map(t => t.name)).toEqual(['Big Breasts'])
    expect(groups.find(g => g.ns === 'other')?.tags.map(t => t.name)).toEqual(['No NS'])
  })
})
