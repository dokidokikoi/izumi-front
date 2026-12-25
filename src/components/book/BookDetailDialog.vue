<script setup lang="ts">
import type { Book, BookQueue, BookUpdateReq } from '~/types'
import { Collection, Delete, Reading } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, reactive, ref, watch } from 'vue'
import { bookApi } from '~/apis/book'
import BookCover from '~/components/book/BookCover.vue'
import {
  bookAuthorLabel,
  bookDisplayName,
  bookFormatLabel,
  bookProgress,
  bookReadActionLabel,
  bookStatus,
  bookStatusLabel,
  fileNameFromPath,
} from '~/utils/book'
import { formatFileSize } from '~/utils/comic'

const props = defineProps<{
  modelValue: boolean
  book: Book | null
  queues: BookQueue[]
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'saved', book: Book): void
  (e: 'read', book: Book): void
  (e: 'addQueue', payload: { queueId: number, book: Book }): void
  (e: 'createQueue', book: Book): void
  (e: 'deleted', id: number): void
}>()

const saving = ref(false)
const deleting = ref(false)

const form = reactive({
  title: '',
  author: '',
  publisher: '',
  language: '',
  isbn: '',
  description: '',
})

watch(() => [props.modelValue, props.book?.id], ([open]) => {
  if (open && props.book) {
    form.title = props.book.title ?? ''
    form.author = props.book.author ?? ''
    form.publisher = props.book.publisher ?? ''
    form.language = props.book.language ?? ''
    form.isbn = props.book.isbn ?? ''
    form.description = props.book.description ?? ''
  }
}, { immediate: true })

const progress = computed(() => bookProgress(props.book))
const statusLabel = computed(() => bookStatusLabel(props.book))
const status = computed(() => bookStatus(props.book))

function close() {
  emit('update:modelValue', false)
}

async function save() {
  if (!props.book)
    return
  if (!form.title.trim()) {
    ElMessage.warning('书名不能为空')
    return
  }
  saving.value = true
  try {
    const payload: BookUpdateReq = {
      title: form.title.trim(),
      author: form.author.trim(),
      publisher: form.publisher.trim(),
      language: form.language.trim(),
      isbn: form.isbn.trim(),
      description: form.description.trim(),
    }
    const res = await bookApi.update(props.book.id, payload)
    if (res.data) {
      emit('saved', res.data)
      ElMessage.success('书籍信息已保存')
    }
  }
  catch {}
  finally {
    saving.value = false
  }
}

async function removeBook() {
  if (!props.book)
    return
  try {
    await ElMessageBox.confirm(
      `确定要从书库中移除《${bookDisplayName(props.book)}》吗？\n只会删除书籍记录和队列条目，不会删除本地文件。`,
      '移除书籍',
      { confirmButtonText: '移除', cancelButtonText: '取消', type: 'warning' },
    )
  }
  catch {
    return
  }
  deleting.value = true
  try {
    await bookApi.remove(props.book.id)
    ElMessage.success('已从书库移除')
    emit('deleted', props.book.id)
    close()
  }
  catch {}
  finally {
    deleting.value = false
  }
}

function onQueueCommand(command: string | number | object) {
  if (!props.book)
    return
  if (command === '__create__') {
    emit('createQueue', props.book)
    return
  }
  const queueId = Number(command)
  if (Number.isFinite(queueId) && queueId > 0)
    emit('addQueue', { queueId, book: props.book })
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    :title="book ? bookDisplayName(book) : '书籍详情'"
    width="min(94vw, 760px)"
    top="6vh"
    destroy-on-close
    class="book-detail-dialog"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-if="book" class="grid gap-5 sm:grid-cols-[180px_1fr]">
      <!-- 左侧封面与操作 -->
      <div class="mx-auto w-40 sm:mx-0 sm:w-full">
        <div class="aspect-[2/3] w-full overflow-hidden border border-base rounded-xl shadow-sm">
          <BookCover :book="book" />
        </div>

        <div class="mt-3 space-y-2">
          <el-button
            type="primary"
            class="!w-full"
            :icon="Reading"
            @click="emit('read', book)"
          >
            {{ bookReadActionLabel(book) }}
          </el-button>
          <el-dropdown trigger="click" class="w-full !block" @command="onQueueCommand">
            <el-button class="!w-full" :icon="Collection">
              加入队列
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-for="queue in queues" :key="queue.id" :command="queue.id">
                  {{ queue.name }}
                </el-dropdown-item>
                <el-dropdown-item v-if="queues.length" divided command="__create__">
                  新建队列…
                </el-dropdown-item>
                <el-dropdown-item v-else command="__create__">
                  暂无队列，新建队列…
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-button
            class="!ml-0 !w-full"
            type="danger"
            plain
            :icon="Delete"
            :loading="deleting"
            @click="removeBook"
          >
            移除书籍
          </el-button>
        </div>
      </div>

      <!-- 右侧信息与编辑 -->
      <div class="min-w-0 space-y-4">
        <div class="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div class="border border-base rounded-lg bg-page/60 px-2.5 py-2">
            <p class="text-muted">
              格式
            </p>
            <p class="mt-0.5 text-main font-semibold">
              {{ bookFormatLabel(book.format) }}
            </p>
          </div>
          <div class="border border-base rounded-lg bg-page/60 px-2.5 py-2">
            <p class="text-muted">
              大小
            </p>
            <p class="mt-0.5 text-main font-semibold">
              {{ formatFileSize(book.size) || '-' }}
            </p>
          </div>
          <div class="border border-base rounded-lg bg-page/60 px-2.5 py-2">
            <p class="text-muted">
              阅读状态
            </p>
            <p class="mt-0.5 text-main font-semibold">
              {{ statusLabel }}
            </p>
          </div>
          <div class="border border-base rounded-lg bg-page/60 px-2.5 py-2">
            <p class="text-muted">
              页数 / 章节
            </p>
            <p class="mt-0.5 text-main font-semibold">
              {{ book.page_count || '-' }}
            </p>
          </div>
        </div>

        <div v-if="status !== 'unread'" class="space-y-1">
          <div class="h-1.5 w-full overflow-hidden rounded-full bg-input">
            <div
              class="h-full rounded-full transition-all"
              :class="status === 'finished' ? 'bg-success' : 'bg-primary'"
              :style="{ width: `${progress}%` }"
            />
          </div>
          <p class="text-[11px] text-muted">
            {{ status === 'finished' ? '已读完' : `阅读进度 ${Math.round(progress)}%` }}
          </p>
        </div>

        <div class="space-y-3">
          <div>
            <label class="mb-1 block text-xs text-muted">
              书名
            </label>
            <el-input v-model="form.title" maxlength="256" placeholder="书名" />
          </div>
          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs text-muted">
                作者
              </label>
              <el-input v-model="form.author" maxlength="256" placeholder="作者" />
            </div>
            <div>
              <label class="mb-1 block text-xs text-muted">
                出版社
              </label>
              <el-input v-model="form.publisher" maxlength="128" placeholder="出版社" />
            </div>
          </div>
          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs text-muted">
                语言
              </label>
              <el-input v-model="form.language" maxlength="32" placeholder="例如 zh-CN / ja / en" />
            </div>
            <div>
              <label class="mb-1 block text-xs text-muted">
                ISBN
              </label>
              <el-input v-model="form.isbn" maxlength="32" placeholder="ISBN" />
            </div>
          </div>
          <div>
            <label class="mb-1 block text-xs text-muted">
              简介
            </label>
            <el-input
              v-model="form.description"
              type="textarea"
              :rows="3"
              maxlength="4000"
              show-word-limit
              placeholder="书籍简介"
            />
          </div>
        </div>

        <div class="border border-base rounded-xl bg-page/50 p-3 text-xs text-muted">
          <p class="break-all font-mono">
            {{ book.path }}
          </p>
          <p class="mt-1">
            文件：{{ book.file_name || fileNameFromPath(book.path) }}
            <span v-if="book.author">
              · 原始作者：{{ bookAuthorLabel(book) }}
            </span>
          </p>
        </div>

        <div class="flex items-center justify-end gap-2">
          <el-button @click="close">
            关闭
          </el-button>
          <el-button type="primary" :loading="saving" @click="save">
            保存修改
          </el-button>
        </div>
      </div>
    </div>
  </el-dialog>
</template>
