<script setup lang="ts">
import type { Tag } from '~/types'
import { Search } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tagApi } from '~/apis/game'
import { ETAG_NS_OPTIONS } from '~/config/etag'

interface ETagCandidate {
  id: number
  ns: string
  key: string // 原始标签值(英文)
  name: string // 翻译名
  intro: string
  lang: string
  created_at: string
  updated_at: string
}

const props = defineProps<{
  tag: Tag | null
}>()

const emit = defineEmits<{
  (e: 'matched', tag: Pick<Tag, 'id' | 'ns' | 'key' | 'name' | 'intro'>): void
}>()

const visible = defineModel<boolean>('visible', { required: true })

const matchResults = ref<ETagCandidate[]>([])
const matchLoading = ref(false)
const matchNs = ref('female')
const matchKey = ref('')

watch(visible, (open) => {
  if (!open || !props.tag)
    return
  const tagNs = props.tag.ns && props.tag.ns !== 'reclass' ? props.tag.ns : 'female'
  matchNs.value = ETAG_NS_OPTIONS.includes(tagNs) ? tagNs : 'female'
  matchKey.value = props.tag.key || props.tag.name
  matchResults.value = []
  searchETag()
})

function searchETag() {
  matchLoading.value = true
  tagApi.getETag(matchNs.value.trim(), matchKey.value.trim()).then((res) => {
    matchResults.value = (res.data as ETagCandidate[]) || []
  }).finally(() => {
    matchLoading.value = false
  })
}

// 候选项展示名:优先翻译名,其次原始 key
function candidateName(c: ETagCandidate) {
  return c.name || c.key || '-'
}

function confirmMatch(c: ETagCandidate) {
  const tag = props.tag
  if (!tag)
    return
  ElMessageBox.confirm(
    `将「${tag.name}」统一为「${candidateName(c)}」吗?`,
    '确认匹配',
    { confirmButtonText: '确定', cancelButtonText: '取消', type: 'info' },
  ).then(() => {
    tagApi.patchDecided({
      tag_id: tag.id,
      tag: tag.name,
      ns: c.ns,
      key: c.key,
    }).then((res) => {
      const updated = res.data
      ElMessage.success('已保存统一标签')
      emit('matched', {
        id: updated?.id ?? tag.id,
        ns: updated?.ns || c.ns,
        key: updated?.key || c.key,
        name: updated?.name || c.name,
        intro: updated?.intro ?? c.intro,
      })
      visible.value = false
    })
  }).catch(() => {})
}
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="`匹配 ETag - ${tag?.name || ''}`"
    width="min(560px, calc(100vw - 24px))"
    top="8vh"
  >
    <!-- 搜索条件:命名空间 + key 均可修改 -->
    <div class="mb-4 flex flex-col gap-2 sm:flex-row">
      <el-select
        v-model="matchNs"
        filterable
        placeholder="命名空间"
        class="w-full shrink-0 sm:w-36"
        clearable
      >
        <el-option v-for="ns in ETAG_NS_OPTIONS" :key="ns" :label="ns" :value="ns" />
      </el-select>
      <el-input
        v-model="matchKey"
        placeholder="key / 关键词"
        clearable
        @keyup.enter="searchETag"
      />
      <el-button type="primary" :icon="Search" :loading="matchLoading" class="w-full sm:w-auto" @click="searchETag">
        搜索
      </el-button>
    </div>

    <!-- 候选列表 -->
    <div v-loading="matchLoading" class="max-h-[50vh] overflow-y-auto pr-1 space-y-2">
      <button
        v-for="(c, idx) in matchResults"
        :key="idx"
        class="w-full cursor-pointer border border-base rounded-xl bg-card p-3 text-left transition-all hover:border-primary/30 hover:shadow-md"
        @click="confirmMatch(c)"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-main font-semibold">{{ candidateName(c) }}</span>
          <el-tag v-if="c.ns" size="small" type="info">
            {{ c.ns }}
          </el-tag>
        </div>
        <div v-if="c.key && c.key !== candidateName(c)" class="mt-1 truncate text-xs text-muted">
          原始值:{{ c.key }}
        </div>
        <p v-if="c.intro" class="line-clamp-2 mt-1 text-xs text-muted">
          {{ c.intro }}
        </p>
      </button>

      <!-- 空状态 -->
      <div v-if="!matchLoading && !matchResults.length" class="flex flex-col items-center py-10 text-muted">
        <div i="carbon-search-location" class="mb-3 h-10 w-10" />
        <span class="text-sm">没有搜索结果,换个关键词试试</span>
      </div>
    </div>
  </el-dialog>
</template>
