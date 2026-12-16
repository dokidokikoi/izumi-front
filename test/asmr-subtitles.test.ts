import type { AsmrFileEntity } from '~/types'
import { describe, expect, it } from 'vitest'
import { buildTracks } from '~/utils/asmr'
import { findActiveCueIndex, parseSubtitles } from '~/utils/subtitles'

describe('parseSubtitles', () => {
  it('parses vtt cues with identifiers and tags', () => {
    const content = `WEBVTT

cue-1
00:00:01.000 --> 00:00:02.500
Hello <b>world</b> &amp; friends

00:03.000 --> 00:04.000 align:start
Second line
continues`

    const cues = parseSubtitles(content, 'vtt')
    expect(cues).toHaveLength(2)
    expect(cues[0]).toEqual({ start: 1, end: 2.5, text: 'Hello world & friends' })
    expect(cues[1]).toEqual({ start: 3, end: 4, text: 'Second line\ncontinues' })
  })

  it('parses srt cues with comma timestamps', () => {
    const content = `1
00:00:05,250 --> 00:00:07,000
First

2
01:02:03,500 --> 01:02:05,000
Second`

    const cues = parseSubtitles(content, 'srt')
    expect(cues).toHaveLength(2)
    expect(cues[0]).toEqual({ start: 5.25, end: 7, text: 'First' })
    expect(cues[1].start).toBeCloseTo(3723.5)
    expect(cues[1].end).toBeCloseTo(3725)
  })

  it('parses ass dialogue lines', () => {
    const content = `[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.50,0:00:03.00,Default,,0,0,0,,{\\i1}Hello\\Nworld
Dialogue: 0,0:00:04.00,0:00:05.00,Default,,0,0,0,,Second, with comma`

    const cues = parseSubtitles(content, 'ass')
    expect(cues).toHaveLength(2)
    expect(cues[0]).toEqual({ start: 1.5, end: 3, text: 'Hello\nworld' })
    expect(cues[1]).toEqual({ start: 4, end: 5, text: 'Second, with comma' })
  })

  it('parses lrc lines with metadata, multiple timestamps and enhanced tags', () => {
    const content = `\uFEFF[by:Arctime]
[offset:500]
[00:01.20]第一句
[00:03.5] 第二句
[00:05.00]
[00:08.00][00:10.00]循环<00:08.50>字幕
[01:02.345]第三句

[01:02.345]翻译行`

    const cues = parseSubtitles(content, 'lrc')
    expect(cues).toHaveLength(5)
    expect(cues[0]).toEqual({ start: 0.7, end: 3, text: '第一句' })
    expect(cues[1]).toEqual({ start: 3, end: 7.5, text: '第二句' })
    expect(cues[2]).toEqual({ start: 7.5, end: 9.5, text: '循环字幕' })
    expect(cues[3].start).toBe(9.5)
    expect(cues[3].end).toBeCloseTo(61.845)
    expect(cues[3].text).toBe('循环字幕')
    expect(cues[4].start).toBeCloseTo(61.845)
    expect(cues[4].end).toBe(Number.POSITIVE_INFINITY)
    expect(cues[4].text).toBe('第三句\n翻译行')
  })
})

describe('findActiveCueIndex', () => {
  const cues = [
    { start: 0, end: 1, text: 'a' },
    { start: 2, end: 3, text: 'b' },
    { start: 3.5, end: 4, text: 'c' },
  ]

  it('finds the active cue', () => {
    expect(findActiveCueIndex(cues, 0.5)).toBe(0)
    expect(findActiveCueIndex(cues, 2.5)).toBe(1)
    expect(findActiveCueIndex(cues, 3.75)).toBe(2)
  })

  it('returns -1 in gaps and after the end', () => {
    expect(findActiveCueIndex(cues, 1.5)).toBe(-1)
    expect(findActiveCueIndex(cues, 5)).toBe(-1)
  })
})

describe('buildTracks', () => {
  const tree: AsmrFileEntity[] = [{
    name: 'WAV',
    type: 'folder',
    children: [
      { name: 'Track01.wav', type: 'aduio', children: null },
      { name: 'Track01.wav.vtt', type: 'subtitle', children: null },
      { name: 'Track02.mp3', type: 'audio', children: null },
      { name: 'Track02.srt', type: 'subtitle', children: null },
      { name: 'Track03.wav', type: 'aduio', children: null },
      { name: 'Track04.mp3', type: 'audio', children: null },
      { name: 'Track04.lrc', type: 'subtitle', children: null },
      { name: 'Track05.wav', type: 'aduio', children: null },
      { name: 'Track06.mp3', type: 'audio', children: null },
      // 旧文件树未识别 .lrc 时 type 为空，仍应按扩展名关联
      { name: 'Track06.lrc', type: '', children: null },
    ],
  }]

  it('builds playable tracks and matches subtitles', () => {
    const tracks = buildTracks(tree)
    expect(tracks).toHaveLength(6)
    expect(tracks[0]).toEqual({
      name: 'Track01.wav',
      path: 'WAV/Track01.wav',
      subtitle: { name: 'Track01.wav.vtt', path: 'WAV/Track01.wav.vtt', format: 'vtt' },
    })
    expect(tracks[1].subtitle?.format).toBe('srt')
    expect(tracks[1].subtitle?.path).toBe('WAV/Track02.srt')
    expect(tracks[2].subtitle).toBeNull()
    expect(tracks[3].subtitle).toEqual({ name: 'Track04.lrc', path: 'WAV/Track04.lrc', format: 'lrc' })
    expect(tracks[4].subtitle).toBeNull()
    expect(tracks[5].subtitle).toEqual({ name: 'Track06.lrc', path: 'WAV/Track06.lrc', format: 'lrc' })
  })
})
