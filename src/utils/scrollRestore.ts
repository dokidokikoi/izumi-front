interface PageSnapshot<T = unknown> {
  position: number | null
  scrollTop: number
  state: T
}

const MAIN_SCROLL_SELECTOR = '.mainRef'

const snapshots = new Map<string, PageSnapshot>()

function snapshotKey(page: string, fullPath: string) {
  return `${page}:${fullPath}`
}

function getScrollContainer(): HTMLElement | null {
  if (typeof document === 'undefined')
    return null
  return document.querySelector<HTMLElement>(MAIN_SCROLL_SELECTOR)
}

function getHistoryPosition(): number | null {
  if (typeof window === 'undefined')
    return null
  const position = (window.history.state as { position?: unknown } | null)?.position
  return typeof position === 'number' ? position : null
}

/**
 * 离开列表页前保存 .mainRef 的滚动位置与列表状态。
 * 记录当前历史记录的位置，确保只有真正返回该历史记录时才恢复。
 */
export function savePageSnapshot<T>(page: string, fullPath: string, state: T) {
  const container = getScrollContainer()
  if (!container)
    return
  snapshots.set(snapshotKey(page, fullPath), {
    position: getHistoryPosition(),
    scrollTop: container.scrollTop,
    state,
  })
}

/**
 * 读取并移除对应页面的快照。
 * 如果当前历史记录位置与保存时不一致（例如重新点击导航进入），则视为新进入，不恢复。
 */
export function takePageSnapshot<T>(page: string, fullPath: string): { scrollTop: number, state: T } | null {
  const key = snapshotKey(page, fullPath)
  const snapshot = snapshots.get(key)
  if (!snapshot)
    return null

  const position = getHistoryPosition()
  if (snapshot.position != null && position != null && snapshot.position !== position)
    return null

  snapshots.delete(key)
  return {
    scrollTop: snapshot.scrollTop,
    state: snapshot.state as T,
  }
}

/** 恢复 .mainRef 的滚动位置 */
export function restoreMainScroll(scrollTop: number) {
  const container = getScrollContainer()
  if (container)
    container.scrollTop = Math.max(0, scrollTop)
}
