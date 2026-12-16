<script setup lang="ts">
import type { Comic, ComicUpdateReq, Link } from '~/types'
import { Delete, Plus } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { computed, reactive, ref, watch } from 'vue'
import { comicApi } from '~/apis/comic'
import { comicLanguageLabel, groupComicTags } from '~/utils/comic'

const props = defineProps<{
  comic: Comic | null
}>()
const emit = defineEmits<{
  (e: 'saved', comic: Comic): void
}>()
const visible = defineModel<boolean>({ default: false })

const saving = ref(false)

const form = reactive({
  name: '',
  aliasText: '',
  type: '',
  language: '',
  series: '',
  issue_date: null as string | null,
  story: '',
  uploader: '',
  rating: 0,
  favorites: 0,
  tagNames: [] as string[],
  links: [] as Link[],
})

const languageOptions = computed(() => (
  ['ja', 'zh-cn', 'zh-tw', 'zh', 'en', 'ko', 'es', 'fr', 'de', 'it', 'pt', 'ru']
    .map(value => ({ value, label: comicLanguageLabel(value) }))
))

const tagGroups = computed(() => {
  const tags: { ns: string, name: string }[] = []
  const existingNames = new Set<string>()
  for (const tag of props.comic?.tags ?? []) {
    if (tag.ns !== 'language' && tag.name) {
      tags.push({ ns: tag.ns || 'other', name: tag.name })
      existingNames.add(tag.name)
    }
  }
  for (const name of form.tagNames) {
    if (!existingNames.has(name))
      tags.push({ ns: 'other', name })
  }
  return groupComicTags(tags)
})

function toDateInput(value?: string | null) {
  if (!value)
    return null
  const date = value.slice(0, 10)
  if (!date || date.startsWith('0001-01-01') || date.startsWith('0101-01-01'))
    return null
  return date
}

function initForm(comic: Comic) {
  form.name = comic.name ?? ''
  form.aliasText = (comic.alias ?? []).join('\n')
  form.type = comic.type ?? ''
  form.language = comic.language ?? ''
  form.series = comic.series ?? ''
  form.issue_date = toDateInput(comic.issue_date)
  form.story = comic.story ?? ''
  form.uploader = comic.uploader ?? ''
  form.rating = Number.isFinite(comic.rating) ? comic.rating : 0
  form.favorites = Number.isFinite(comic.favorites) ? comic.favorites : 0
  form.tagNames = (comic.tags ?? [])
    .filter(tag => tag.ns !== 'language' && tag.name)
    .map(tag => tag.name)
  form.links = (comic.links ?? []).map(link => ({
    name: link.name ?? '',
    url: link.url ?? '',
    type: link.type ?? 'source',
  }))
}

watch(
  () => [visible.value, props.comic] as const,
  ([open, comic]) => {
    if (open && comic)
      initForm(comic)
  },
  { immediate: true },
)

function splitAliases(text: string) {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of text.split(/[\n,，;；]+/)) {
    const value = part.trim()
    if (!value)
      continue
    const key = value.toLowerCase()
    if (seen.has(key))
      continue
    seen.add(key)
    out.push(value)
  }
  return out
}

function buildTags() {
  const existing = new Map<string, { ns: string, key: string, name: string }>()
  for (const tag of props.comic?.tags ?? []) {
    if (tag.ns !== 'language' && tag.name)
      existing.set(tag.name, { ns: tag.ns, key: tag.key, name: tag.name })
  }
  return form.tagNames.map((name) => {
    const found = existing.get(name)
    return found ?? { ns: 'other', key: '', name }
  })
}

function addLink() {
  form.links.push({ name: '', url: '', type: 'source' })
}

function removeLink(index: number) {
  form.links.splice(index, 1)
}

async function save() {
  if (!props.comic || saving.value)
    return
  const payload: ComicUpdateReq = {
    name: form.name.trim(),
    alias: splitAliases(form.aliasText),
    type: form.type.trim(),
    language: form.language.trim(),
    series: form.series.trim(),
    issue_date: form.issue_date || '',
    story: form.story.trim(),
    uploader: form.uploader.trim(),
    rating: Number(form.rating) || 0,
    favorites: Number(form.favorites) || 0,
    tags: buildTags(),
    links: form.links
      .map(link => ({
        name: link.name.trim(),
        url: link.url.trim(),
        type: link.type || 'source',
      }))
      .filter(link => link.url),
  }

  saving.value = true
  try {
    const res = await comicApi.update(props.comic.id, payload)
    let updated = res.data
    if (!updated) {
      const detail = await comicApi.get(props.comic.id)
      updated = detail.data
    }
    if (updated)
      emit('saved', updated)
    ElMessage.success('元数据已更新')
    visible.value = false
  }
  catch {
    ElMessage.error('元数据保存失败')
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <el-dialog
    v-model="visible"
    title="编辑元数据"
    width="min(720px, 94vw)"
    top="6vh"
    :close-on-click-modal="false"
  >
    <div class="max-h-[68vh] overflow-y-auto px-1 pb-1">
      <div class="space-y-4">
        <div>
          <label class="mb-1.5 block text-xs text-muted font-medium">标题</label>
          <el-input v-model="form.name" placeholder="漫画标题" clearable />
        </div>

        <div>
          <label class="mb-1.5 block text-xs text-muted font-medium">别名</label>
          <el-input
            v-model="form.aliasText"
            type="textarea"
            :rows="2"
            placeholder="每行一个别名，也可用逗号分隔"
          />
        </div>

        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="mb-1.5 block text-xs text-muted font-medium">类型</label>
            <el-input v-model="form.type" placeholder="例如 doujinshi / manga" clearable />
          </div>
          <div>
            <label class="mb-1.5 block text-xs text-muted font-medium">语言</label>
            <el-select
              v-model="form.language"

              clearable filterable allow-create
              placeholder="选择或输入语言代码"
              class="w-full"
            >
              <el-option
                v-for="option in languageOptions"
                :key="option.value"
                :value="option.value"
                :label="`${option.label} (${option.value})`"
              />
            </el-select>
          </div>
          <div>
            <label class="mb-1.5 block text-xs text-muted font-medium">系列</label>
            <el-input v-model="form.series" placeholder="所属系列 / 原作" clearable />
          </div>
          <div>
            <label class="mb-1.5 block text-xs text-muted font-medium">发售日期</label>
            <el-date-picker
              v-model="form.issue_date"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="选择日期"
              clearable
              class="!w-full"
            />
          </div>
          <div>
            <label class="mb-1.5 block text-xs text-muted font-medium">评分</label>
            <el-input-number
              v-model="form.rating"
              :min="0"
              :max="10"
              :step="0.1"
              :precision="2"
              controls-position="right"
              class="!w-full"
            />
          </div>
          <div>
            <label class="mb-1.5 block text-xs text-muted font-medium">收藏数</label>
            <el-input-number
              v-model="form.favorites"
              :min="0"
              :step="1"
              :precision="0"
              controls-position="right"
              class="!w-full"
            />
          </div>
          <div class="sm:col-span-2">
            <label class="mb-1.5 block text-xs text-muted font-medium">上传者</label>
            <el-input v-model="form.uploader" placeholder="上传者" clearable />
          </div>
        </div>

        <div>
          <label class="mb-1.5 block text-xs text-muted font-medium">标签</label>
          <el-select
            v-model="form.tagNames"

            filterable allow-create clearable multiple default-first-option
            placeholder="选择已有标签，或输入后回车新增"
            class="w-full"
          >
            <el-option-group v-for="group in tagGroups" :key="group.ns" :label="group.ns">
              <el-option v-for="tag in group.tags" :key="tag.name" :value="tag.name" :label="tag.name" />
            </el-option-group>
          </el-select>
        </div>

        <div>
          <label class="mb-1.5 block text-xs text-muted font-medium">简介</label>
          <el-input
            v-model="form.story"
            type="textarea"
            :rows="5"
            placeholder="漫画简介"
          />
        </div>

        <div>
          <div class="mb-1.5 flex items-center justify-between">
            <label class="text-xs text-muted font-medium">相关链接</label>
            <el-button size="small" plain :icon="Plus" @click="addLink">
              添加链接
            </el-button>
          </div>
          <div v-if="!form.links.length" class="rounded-lg bg-page/60 px-3 py-2 text-[11px] text-muted">
            暂无相关链接
          </div>
          <div v-else class="space-y-2">
            <div v-for="(link, idx) in form.links" :key="idx" class="flex flex-col gap-2 sm:flex-row">
              <el-input v-model="link.name" placeholder="名称（可选）" class="sm:w-36" />
              <el-input v-model="link.url" placeholder="https://..." class="min-w-0 flex-1" />
              <el-button
                type="danger"
                plain
                circle
                :icon="Delete"
                class="shrink-0"
                aria-label="删除链接"
                @click="removeLink(idx)"
              />
            </div>
          </div>
        </div>
      </div>
    </div>

    <template #footer>
      <el-button @click="visible = false">
        取消
      </el-button>
      <el-button type="primary" :loading="saving" @click="save">
        保存
      </el-button>
    </template>
  </el-dialog>
</template>
