<script setup lang="ts">
import type { Book, BookQueue } from '~/types'
import { ArrowDown, Reading, View } from '@element-plus/icons-vue'
import { computed } from 'vue'
import BookCover from '~/components/book/BookCover.vue'
import {
  bookAuthorLabel,
  bookDisplayName,
  bookFormatLabel,
  bookProgress,
  bookReadActionLabel,
  bookStatus,
  bookStatusLabel,
} from '~/utils/book'

const props = defineProps<{
  book: Book
  queues: BookQueue[]
}>()

const emit = defineEmits<{
  (e: 'read', book: Book): void
  (e: 'detail', book: Book): void
  (e: 'addQueue', payload: { queueId: number, book: Book }): void
  (e: 'createQueue', book: Book): void
}>()

const progress = computed(() => bookProgress(props.book))
const status = computed(() => bookStatus(props.book))
const formatLabel = computed(() => bookFormatLabel(props.book.format))

function onQueueCommand(command: string | number | object) {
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
  <article
    class="group relative overflow-hidden border border-base rounded-2xl bg-card shadow-sm transition-[transform,box-shadow,border-color] duration-200 hover:border-primary/30 hover:shadow-lg hover:-translate-y-0.5"
  >
    <button
      type="button"
      class="block w-full text-left"
      :aria-label="`查看《${bookDisplayName(book)}》详情`"
      @click="emit('detail', book)"
    >
      <div class="relative aspect-[2/3] w-full overflow-hidden bg-input">
        <BookCover :book="book" rounded="rounded-none" class="transition-transform duration-300 group-hover:scale-[1.03]" />

        <span
          v-if="status !== 'unread'"
          class="absolute right-1.5 top-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-medium backdrop-blur-sm"
          :class="status === 'finished' ? 'bg-success/90 text-white' : 'bg-black/60 text-white'"
        >
          {{ status === 'finished' ? '已读完' : `${Math.round(progress)}%` }}
        </span>

        <div
          v-if="progress > 0"
          class="absolute inset-x-0 bottom-0 h-1 bg-black/20"
        >
          <div
            class="h-full bg-primary transition-all"
            :style="{ width: `${progress}%` }"
          />
        </div>
      </div>
    </button>

    <div class="p-3">
      <button
        type="button"
        class="block w-full text-left"
        :title="bookDisplayName(book)"
        @click="emit('detail', book)"
      >
        <h3 class="truncate text-sm text-main font-semibold transition-colors group-hover:text-primary">
          {{ bookDisplayName(book) }}
        </h3>
        <p class="mt-0.5 truncate text-xs text-muted">
          {{ bookAuthorLabel(book) }} · {{ formatLabel }}
        </p>
      </button>

      <div class="mt-2.5 flex items-center gap-1.5">
        <button
          type="button"
          class="min-w-0 flex flex-1 items-center justify-center gap-1 rounded-lg from-primary to-hover bg-gradient-to-r px-2 py-1.5 text-xs text-text font-medium transition hover:opacity-90"
          @click.stop="emit('read', book)"
        >
          <el-icon :size="13">
            <Reading />
          </el-icon>
          <span class="truncate">{{ bookReadActionLabel(book) }}</span>
        </button>

        <el-dropdown trigger="click" placement="bottom-end" @command="onQueueCommand">
          <button
            type="button"
            class="h-7 w-7 flex shrink-0 items-center justify-center border border-base rounded-lg text-muted transition hover:border-primary/40 hover:text-primary"
            title="加入阅读队列"
            aria-label="加入阅读队列"
            @click.stop
          >
            <el-icon :size="14">
              <ArrowDown />
            </el-icon>
          </button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item
                v-for="queue in queues"
                :key="queue.id"
                :command="queue.id"
              >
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

        <button
          type="button"
          class="h-7 w-7 flex shrink-0 items-center justify-center border border-base rounded-lg text-muted transition hover:border-primary/40 hover:text-primary"
          title="查看详情"
          aria-label="查看详情"
          @click.stop="emit('detail', book)"
        >
          <el-icon :size="14">
            <View />
          </el-icon>
        </button>
      </div>

      <p v-if="status === 'reading'" class="mt-1.5 truncate text-[11px] text-muted">
        {{ bookStatusLabel(book) }}
      </p>
    </div>
  </article>
</template>
