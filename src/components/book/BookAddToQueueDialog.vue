<script setup lang="ts">
import type { Book, BookQueue, BookQueueDetail } from '~/types'
import { Search } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { computed, reactive, ref, watch } from 'vue'
import { bookApi } from '~/apis/book'
import BookCover from '~/components/book/BookCover.vue'
import {
  bookAuthorLabel,
  bookDisplayName,
  bookFormatLabel,
  bookProgress,
  bookStatusLabel,
} from '~/utils/book'

const props = defineProps<{
  modelValue: boolean
  queue: BookQueue | null
  existingIds: number[]
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'added', detail: BookQueueDetail): void
}>()

const keyword = ref('')
const list = ref<Book[]>([])
const loading = ref(false)
const submitting = ref(false)
const selected = reactive(new Set<number>())
let searchTimer: ReturnType<typeof setTimeout> | undefined
let token = 0

const existingSet = computed(() => new Set(props.existingIds))
const selectableBooks = computed(() => list.value.filter(book => !existingSet.value.has(book.id)))
const allSelected = computed(() => (
  selectableBooks.value.length > 0 && selectableBooks.value.every(book => selected.has(book.id))
))

async function loadBooks() {
  const current = ++token
  loading.value = true
  try {
    const res = await bookApi.search({
      keyword: keyword.value.trim(),
      page: 1,
      page_size: 60,
      order_by: 'id desc',
    })
    if (current !== token)
      return
    list.value = res.data?.list ?? []
  }
  catch {
    if (current === token)
      list.value = []
  }
  finally {
    if (current === token)
      loading.value = false
  }
}

function onKeywordChange() {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => void loadBooks(), 250)
}

watch(() => props.modelValue, (open) => {
  if (!open)
    return
  keyword.value = ''
  selected.clear()
  void loadBooks()
})

function toggle(book: Book) {
  if (existingSet.value.has(book.id))
    return
  if (selected.has(book.id))
    selected.delete(book.id)
  else
    selected.add(book.id)
}

function toggleAll() {
  if (allSelected.value) {
    selected.clear()
  }
  else {
    for (const book of selectableBooks.value)
      selected.add(book.id)
  }
}

function close() {
  emit('update:modelValue', false)
}

async function confirm() {
  if (!props.queue) {
    return
  }
  if (!selected.size) {
    ElMessage.warning('请先选择要加入队列的书籍')
    return
  }
  submitting.value = true
  try {
    const ids = [...selected]
    const res = await bookApi.addQueueBooks(props.queue.id, ids)
    if (res.data)
      emit('added', res.data)
    ElMessage.success(`已添加 ${ids.length} 本书到「${props.queue.name}」`)
    close()
  }
  catch {}
  finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    :title="queue ? `添加书籍到「${queue.name}」` : '添加书籍到队列'"
    width="min(94vw, 720px)"
    top="6vh"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="space-y-4">
      <div class="flex flex-wrap items-center gap-2">
        <el-input
          v-model="keyword"
          clearable
          class="min-w-0 flex-1"
          placeholder="搜索书名 / 作者 / 文件名"
          :prefix-icon="Search"
          @input="onKeywordChange"
          @keyup.enter="loadBooks"
          @clear="loadBooks"
        />
        <el-button :disabled="!selectableBooks.length" @click="toggleAll">
          {{ allSelected ? '取消全选' : '全选' }}
        </el-button>
      </div>

      <div v-loading="loading" class="max-h-[52vh] min-h-48 overflow-y-auto border border-base rounded-xl">
        <div v-if="!loading && !list.length" class="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center text-muted">
          <div i-carbon-catalog class="h-10 w-10 opacity-40" />
          <p class="text-sm">
            {{ keyword.trim() ? '没有找到匹配的书籍' : '书库中还没有书籍' }}
          </p>
        </div>

        <button
          v-for="book in list"
          :key="book.id"
          type="button"
          class="w-full flex items-center gap-3 border-b border-base px-3 py-2.5 text-left transition last:border-b-0 hover:bg-page"
          :class="[
            existingSet.has(book.id) ? 'cursor-default opacity-55' : 'cursor-pointer',
            selected.has(book.id) ? 'bg-primary/5' : '',
          ]"
          @click="toggle(book)"
        >
          <span
            class="h-[18px] w-[18px] flex shrink-0 items-center justify-center border-2 rounded transition"
            :class="selected.has(book.id)
              ? 'border-primary bg-primary text-text'
              : existingSet.has(book.id)
                ? 'border-base bg-input text-faint'
                : 'border-strong bg-card'"
          >
            <span v-if="selected.has(book.id)" class="i-carbon-checkmark h-3 w-3" />
          </span>

          <div class="h-14 w-10 shrink-0 overflow-hidden bg-input">
            <BookCover :book="book" rounded="rounded-md" />
          </div>

          <div class="min-w-0 flex-1">
            <p class="truncate text-sm text-main font-medium">
              {{ bookDisplayName(book) }}
            </p>
            <p class="mt-0.5 truncate text-xs text-muted">
              {{ bookAuthorLabel(book) }} · {{ bookFormatLabel(book.format) }}
              <template v-if="bookProgress(book) > 0">
                · {{ bookStatusLabel(book) }}
              </template>
            </p>
          </div>

          <span v-if="existingSet.has(book.id)" class="shrink-0 rounded-full bg-input px-2 py-0.5 text-[11px] text-muted">
            已在队列
          </span>
        </button>
      </div>
    </div>

    <template #footer>
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs text-muted">
          已选 {{ selected.size }} 本
        </span>
        <div class="flex items-center gap-2">
          <el-button @click="close">
            取消
          </el-button>
          <el-button type="primary" :loading="submitting" :disabled="!selected.size" @click="confirm">
            加入队列
          </el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>
