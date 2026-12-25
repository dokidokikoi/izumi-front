<script setup lang="ts">
import type { Game, Link } from '~/types'
import { MagicStick } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { computed, ref, watch } from 'vue'
import { gameApi } from '~/apis/game'
import { resolveGameScrapeLinks, resolveGameScrapeTarget } from '~/utils/gameScrape'

const props = defineProps<{
  modelValue: boolean
  game: Partial<Game> | null
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'rescraped', game: Game): void
}>()

const loading = ref(false)
const errorMsg = ref('')
const selected = ref<string[]>([])

const available = computed(() => resolveGameScrapeLinks(props.game?.links))
const unsupportedCount = computed(() => (
  (props.game?.links ?? []).filter(link => link?.url && !resolveGameScrapeTarget(link.url)).length
))
const selectedLinks = computed(() => available.value.filter(item => selected.value.includes(item.key)))
const allSelected = computed(() => available.value.length > 0 && available.value.every(item => selected.value.includes(item.key)))

watch(
  () => [props.modelValue, props.game?.id, (props.game?.links ?? []).map(link => link?.url ?? '').join('|')],
  ([open]) => {
    if (open) {
      selected.value = available.value.map(item => item.key)
      errorMsg.value = ''
    }
  },
  { immediate: true },
)

function close() {
  if (loading.value)
    return
  emit('update:modelValue', false)
}

function toggle(key: string) {
  if (loading.value)
    return
  selected.value = selected.value.includes(key)
    ? selected.value.filter(k => k !== key)
    : [...selected.value, key]
}

function toggleAll() {
  if (loading.value)
    return
  selected.value = allSelected.value ? [] : available.value.map(item => item.key)
}

async function submit() {
  if (!props.game?.id) {
    ElMessage.warning('缺少游戏 ID')
    return
  }
  if (!selectedLinks.value.length) {
    ElMessage.warning('请先选择至少一个刮削来源链接')
    return
  }
  loading.value = true
  errorMsg.value = ''
  try {
    const items = selectedLinks.value
    const res = await gameApi.rescrape({
      game_id: props.game.id,
      links: items.map(item => item.link as Link),
      objs: items.map(item => ({ name: item.scraper, url: item.url })),
    })
    if (res.data)
      emit('rescraped', res.data)
    ElMessage.success('重新刮削完成，游戏信息已更新')
    emit('update:modelValue', false)
  }
  catch (err: any) {
    errorMsg.value = err?.message || err?.response?.data?.message || '重新刮削失败，请稍后重试'
    if (err?.isAxiosError)
      ElMessage.error(errorMsg.value)
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    :title="`重新刮削${game?.name ? ` · ${game.name}` : ''}`"
    width="min(94vw, 640px)"
    top="7vh"
    destroy-on-close
    :close-on-click-modal="!loading"
    :close-on-press-escape="!loading"
    :show-close="!loading"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="space-y-4">
      <div class="border border-primary/20 rounded-xl bg-primary/5 p-3 text-xs text-muted leading-relaxed">
        选择要使用的相关链接作为刮削来源，刮削结果会合并并更新当前游戏的信息。
        <span v-if="unsupportedCount">
          另有 {{ unsupportedCount }} 个相关链接不属于支持的刮削来源。
        </span>
      </div>

      <template v-if="available.length">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm text-main font-semibold">
            可用来源链接（{{ available.length }}）
          </span>
          <el-button link type="primary" size="small" :disabled="loading" @click="toggleAll">
            {{ allSelected ? '取消全选' : '全选' }}
          </el-button>
        </div>

        <div class="max-h-[46vh] overflow-y-auto pr-0.5 space-y-2">
          <button
            v-for="item in available"
            :key="item.key"
            type="button"
            class="w-full flex items-start gap-3 border rounded-xl p-3 text-left transition disabled:cursor-default"
            :class="selected.includes(item.key)
              ? 'border-primary/50 bg-primary/5 hover:border-primary/60'
              : 'border-base bg-card hover:border-primary/30'"
            :disabled="loading"
            @click="toggle(item.key)"
          >
            <span
              class="mt-0.5 h-[18px] w-[18px] flex shrink-0 items-center justify-center border-2 rounded transition"
              :class="selected.includes(item.key)
                ? 'border-primary bg-primary text-text'
                : 'border-strong bg-card'"
            >
              <span v-if="selected.includes(item.key)" i-carbon-checkmark class="h-3 w-3" />
            </span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="shrink-0 rounded bg-primary/10 px-2 py-0.5 text-[10px] text-primary font-semibold">
                  {{ item.label }}
                </span>
                <span class="min-w-0 truncate text-sm text-main font-medium">
                  {{ item.link.name || item.label }}
                </span>
              </div>
              <p class="mt-1 truncate text-xs text-muted" :title="item.link.url">
                {{ item.link.url }}
              </p>
            </div>
          </button>
        </div>
      </template>

      <div
        v-else
        class="flex flex-col items-center justify-center gap-2 border border-base rounded-xl border-dashed px-4 py-10 text-center text-muted"
      >
        <div i-carbon-link class="h-8 w-8 opacity-40" />
        <p class="text-sm text-main font-medium">
          当前游戏没有可用于刮削的相关链接
        </p>
        <p class="max-w-sm text-xs text-muted">
          在「相关链接」中添加 Bangumi、DLsite、Getchu、GGBases、2DFan 或 VNDB 的来源链接后，即可使用链接重新刮削。
        </p>
      </div>

      <div v-if="loading" class="flex items-center gap-2 rounded-lg bg-primary/5 px-3 py-2 text-xs text-primary">
        <span class="inline-block h-3.5 w-3.5 animate-spin border-2 border-primary/30 border-t-primary rounded-full" />
        正在从 {{ selectedLinks.length }} 个来源刮削，请稍候…
      </div>

      <div v-if="errorMsg" class="rounded-lg bg-error/10 px-3 py-2 text-xs text-error">
        {{ errorMsg }}
      </div>
    </div>

    <template #footer>
      <div class="flex justify-end gap-2">
        <el-button :disabled="loading" @click="close">
          取消
        </el-button>
        <el-button
          type="primary"
          :icon="MagicStick"
          :loading="loading"
          :disabled="!selectedLinks.length"
          @click="submit"
        >
          开始重新刮削
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>
