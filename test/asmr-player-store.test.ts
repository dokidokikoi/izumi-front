import type { AsmrTrack } from '~/utils/asmr'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAsmrPlayerStore } from '~/stores/asmrPlayer'

const tracks: AsmrTrack[] = [
  { name: 'a.mp3', path: 'a.mp3', subtitle: null },
  { name: 'b.mp3', path: 'b.mp3', subtitle: null },
]

const subtitledTracks: AsmrTrack[] = [
  {
    name: 'a.mp3',
    path: 'a.mp3',
    subtitle: { name: 'a.vtt', path: 'a.vtt', format: 'vtt' },
  },
]

// 用可派发事件的假 audio 替换浏览器实现
class FakeAudio extends EventTarget {
  static instances: FakeAudio[] = []

  src = ''
  preload = ''
  volume = 1
  playbackRate = 1
  currentTime = 0
  duration = 120
  paused = true

  constructor() {
    super()
    FakeAudio.instances.push(this)
  }

  load() {
    this.currentTime = 0
  }

  play() {
    this.paused = false
    this.dispatchEvent(new Event('play'))
    return Promise.resolve()
  }

  pause() {
    this.paused = true
    this.dispatchEvent(new Event('pause'))
  }

  removeAttribute(name: string) {
    if (name === 'src')
      this.src = ''
  }
}

describe('useAsmrPlayerStore', () => {
  beforeEach(() => {
    FakeAudio.instances = []
    vi.stubGlobal('Audio', FakeAudio)
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('starts a global session when a track is selected', async () => {
    const player = useAsmrPlayerStore()
    player.playTrack({ asmrId: 1, workId: 1, title: 'Work A', cover: 'cover.jpg', tracks, path: 'a.mp3' })
    await Promise.resolve()

    expect(player.workId).toBe(1)
    expect(player.currentPath).toBe('a.mp3')
    expect(player.currentTrack?.name).toBe('a.mp3')
    expect(player.hasSession).toBe(true)
    expect(player.isPlaying).toBe(true)
    expect(FakeAudio.instances[0]?.src).toContain('/asmr/work/1/file?path=a.mp3')
  })

  it('toggles play/pause on the same track and switches works', async () => {
    const player = useAsmrPlayerStore()
    player.playTrack({ asmrId: 1, workId: 1, title: 'Work A', tracks, path: 'a.mp3' })
    await player.toggle()
    expect(player.isPlaying).toBe(false)

    await player.toggle()
    expect(player.isPlaying).toBe(true)

    player.playTrack({ asmrId: 2, workId: 2, title: 'Work B', tracks, path: 'b.mp3' })
    await Promise.resolve()
    expect(player.workId).toBe(2)
    expect(player.currentPath).toBe('b.mp3')
    expect(player.isPlaying).toBe(true)
    expect(FakeAudio.instances[0]?.src).toContain('/asmr/work/2/file?path=b.mp3')
  })

  it('moves through the queue and auto-advances on ended', async () => {
    const player = useAsmrPlayerStore()
    player.playTrack({ asmrId: 1, workId: 1, title: 'Work A', tracks, path: 'a.mp3' })

    player.next()
    expect(player.currentPath).toBe('b.mp3')
    player.prev()
    expect(player.currentPath).toBe('a.mp3')

    FakeAudio.instances[0]!.dispatchEvent(new Event('ended'))
    expect(player.currentPath).toBe('b.mp3')
    expect(player.isPlaying).toBe(true)
  })

  it('loads subtitles into the global session', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      text: async () => 'WEBVTT\n\n00:00:00.000 --> 00:00:10.000\n你好\n',
    })))

    const player = useAsmrPlayerStore()
    player.playTrack({ asmrId: 1, workId: 1, title: 'Work A', tracks: subtitledTracks, path: 'a.mp3' })

    await vi.waitFor(() => {
      expect(player.cues).toHaveLength(1)
    })
    expect(player.subtitleEnabled).toBe(true)
    expect(player.activeCue?.text).toBe('你好')

    player.subtitleEnabled = false
    expect(player.cues).toHaveLength(1)
  })

  it('stops playback and clears the session', async () => {
    const player = useAsmrPlayerStore()
    player.playTrack({ asmrId: 1, workId: 1, title: 'Work A', tracks, path: 'a.mp3' })
    player.stop()

    expect(player.hasSession).toBe(false)
    expect(player.currentTrack).toBeNull()
    expect(FakeAudio.instances[0]?.paused).toBe(true)
    expect(FakeAudio.instances[0]?.src).toBe('')
  })
})
