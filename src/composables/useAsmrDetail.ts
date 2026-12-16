import type { Ref } from 'vue'
import type { Asmr, AsmrWork } from '~/types'
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { asmrApi } from '~/apis/asmr'
import { useAsmrPlayerStore } from '~/stores/asmrPlayer'

export interface AsmrWorkPreference {
  path?: string
  relIds?: string[] | null
}

export function useAsmrDetail(id: Ref<number>) {
  const player = useAsmrPlayerStore()
  const asmr = ref<Asmr | null>(null)
  const loading = ref(true)
  const error = ref('')
  const selectedIndex = ref(0)

  let loadToken = 0

  const works = computed<AsmrWork[]>(() => (asmr.value?.works ?? []).filter((work): work is AsmrWork => !!work))
  const selectedWork = computed<AsmrWork | null>(() => works.value[selectedIndex.value] ?? works.value[0] ?? null)
  const importedCount = computed(() => works.value.filter(work => !!work.path).length)

  // 默认选中已入库的版本；刷新后可优先保持在指定版本
  function pickIndex(prefer?: AsmrWorkPreference) {
    if (!works.value.length)
      return 0

    if (prefer?.path) {
      const index = works.value.findIndex(work => work.path === prefer.path)
      if (index >= 0)
        return index
    }

    if (prefer?.relIds?.length) {
      const relIds = new Set(prefer.relIds)
      const index = works.value.findIndex(work => work.rel_ids?.some(relId => relIds.has(relId)))
      if (index >= 0)
        return index
    }

    // 从全局播放器返回作品页时，定位到正在播放的版本
    if (player.workId != null) {
      const playing = works.value.findIndex(work => work.id === player.workId)
      if (playing >= 0)
        return playing
    }

    const imported = works.value.findIndex(work => !!work.path)
    return imported >= 0 ? imported : 0
  }

  async function load(prefer?: AsmrWorkPreference) {
    if (!Number.isFinite(id.value) || id.value <= 0) {
      asmr.value = null
      loading.value = false
      error.value = '无效的作品 ID'
      return
    }

    const token = ++loadToken
    loading.value = true
    error.value = ''

    try {
      const res = await asmrApi.get(id.value)
      if (token !== loadToken)
        return
      const data = res.data
      if (!data?.id) {
        asmr.value = null
        error.value = '作品不存在或加载失败'
        return
      }
      asmr.value = data
      selectedIndex.value = pickIndex(prefer)
    }
    catch {
      if (token === loadToken) {
        asmr.value = null
        error.value = '作品不存在或加载失败'
      }
    }
    finally {
      if (token === loadToken)
        loading.value = false
    }
  }

  onMounted(() => load())
  watch(id, () => load())
  onScopeDispose(() => {
    loadToken++
  })

  return {
    asmr,
    loading,
    error,
    works,
    selectedIndex,
    selectedWork,
    importedCount,
    load,
  }
}
