<script setup lang="ts">
import type { Book } from '~/types'
import { computed, ref, watch } from 'vue'
import { bookCoverUrl } from '~/apis/book'
import { bookDisplayName, bookFormatBadgeClass, bookFormatLabel } from '~/utils/book'

const props = withDefaults(defineProps<{
  book: Partial<Book>
  rounded?: string
}>(), {
  rounded: 'rounded-xl',
})

const broken = ref(false)
const hasCover = computed(() => !!props.book?.cover && props.book?.id != null)

watch(() => [props.book?.id, props.book?.cover], () => {
  broken.value = false
})

const formatLabel = computed(() => bookFormatLabel(props.book?.format || props.book?.file_name))
const badgeClass = computed(() => bookFormatBadgeClass(props.book?.format || props.book?.file_name))
</script>

<template>
  <div class="relative h-full w-full overflow-hidden bg-input" :class="rounded">
    <img
      v-if="hasCover && !broken"
      :src="bookCoverUrl(book.id!)"
      :alt="bookDisplayName(book)"
      loading="lazy"
      decoding="async"
      class="block h-full w-full object-cover"
      @error="broken = true"
    >
    <div
      v-else
      class="h-full w-full flex flex-col items-center justify-center gap-2 from-primary/15 via-input to-strong/30 bg-gradient-to-br text-muted"
    >
      <div i-carbon-catalog class="h-9 w-9 opacity-60" />
      <span class="text-[11px] font-semibold tracking-wide opacity-70">
        {{ formatLabel }}
      </span>
    </div>
    <span
      class="absolute left-1.5 top-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold shadow-sm"
      :class="badgeClass"
    >
      {{ formatLabel }}
    </span>
  </div>
</template>
