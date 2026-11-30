import type { PathInfo } from '~/types'
import { computed, ref } from 'vue'
import { asmrLibraryApi } from '~/apis/asmr'

const MAX_WARMUP_ATTEMPTS = 12
const WARMUP_DELAY_MS = 400

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function trimTrailingSlash(path: string) {
  return path.replace(/\/+$/, '') || '/'
}

function parentPath(path: string) {
  const normalized = trimTrailingSlash(path)
  const index = normalized.lastIndexOf('/')
  return index <= 0 ? '/' : normalized.slice(0, index)
}

export function useAsmrBrowser() {
  const roots = ref<string[]>([])
  const root = ref('')
  const currentPath = ref('')
  const selectedPath = ref('')
  const entries = ref<PathInfo[]>([])
  const loading = ref(false)
  const warming = ref(false)
  const error = ref('')

  let listToken = 0

  const dirs = computed(() => entries.value.filter(entry => entry.is_dir))
  const isAtRoot = computed(() => (
    !currentPath.value
    || trimTrailingSlash(currentPath.value) === trimTrailingSlash(root.value)
  ))
  const breadcrumbs = computed(() => {
    const base = trimTrailingSlash(root.value)
    if (!base || !currentPath.value)
      return []

    const current = trimTrailingSlash(currentPath.value)
    const relative = current.startsWith(base) ? current.slice(base.length) : current
    const segments = relative.split('/').filter(Boolean)
    const baseLabel = base.split('/').filter(Boolean).pop() || base
    const result = [{ label: baseLabel, path: base }]
    let acc = base
    for (const segment of segments) {
      acc = `${acc}/${segment}`
      result.push({ label: segment, path: acc })
    }
    return result
  })

  function setRoots(list: string[]) {
    roots.value = [...list]
    if (!root.value || !roots.value.includes(root.value))
      root.value = roots.value[0] ?? ''
  }

  function clear() {
    listToken++
    entries.value = []
    selectedPath.value = ''
    currentPath.value = ''
    error.value = ''
    loading.value = false
    warming.value = false
  }

  // GET /library 首次未命中缓存会返回 null（后台预热），需轮询重试
  async function list(path: string) {
    const normalized = trimTrailingSlash(path)
    if (!normalized)
      return

    const token = ++listToken
    loading.value = true
    warming.value = false
    error.value = ''

    try {
      for (let attempt = 0; attempt < MAX_WARMUP_ATTEMPTS; attempt++) {
        const res = await asmrLibraryApi.ls(normalized)
        if (token !== listToken)
          return

        const data = res.data?.list
        if (Array.isArray(data)) {
          entries.value = data
          currentPath.value = normalized
          selectedPath.value = ''
          return
        }

        // null 表示缓存正在预热，稍后重试
        warming.value = true
        await sleep(WARMUP_DELAY_MS)
        if (token !== listToken)
          return
      }

      error.value = '目录读取超时：可能仍在预热，或路径不存在/没有权限'
    }
    catch {
      if (token === listToken)
        error.value = '目录读取失败，请稍后重试'
    }
    finally {
      if (token === listToken) {
        loading.value = false
        warming.value = false
      }
    }
  }

  async function openRoot(path: string) {
    root.value = path
    await list(path)
  }

  async function enter(path: string) {
    await list(path)
  }

  async function up() {
    if (!currentPath.value || isAtRoot.value)
      return
    const parent = parentPath(currentPath.value)
    const base = trimTrailingSlash(root.value)
    await list(parent.startsWith(base) ? parent : base)
  }

  async function refresh() {
    await list(currentPath.value || root.value)
  }

  function select(entry: PathInfo) {
    if (!entry.is_dir)
      return
    selectedPath.value = entry.path
  }

  return {
    roots,
    root,
    currentPath,
    selectedPath,
    dirs,
    breadcrumbs,
    isAtRoot,
    loading,
    warming,
    error,
    setRoots,
    clear,
    list,
    openRoot,
    enter,
    up,
    refresh,
    select,
  }
}
