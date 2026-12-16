<script setup lang="ts">
import type { Character } from '~/types'
import { Delete, Edit, Female, Male, Microphone } from '@element-plus/icons-vue'
import { imageUrl } from '~/utils/image'

defineProps<{
  char: Character
  showEdit: boolean
}>()

const emit = defineEmits<{
  (e: 'open', char: Character): void
  (e: 'edit'): void
  (e: 'remove'): void
}>()
</script>

<template>
  <div
    class="group relative cursor-pointer overflow-hidden rounded-2xl bg-card shadow-md transition-all duration-300 hover:shadow-primary/20 hover:shadow-xl focus-within:ring-2 focus-within:ring-primary/30 hover:-translate-y-1"
    tabindex="0"
    @click="!showEdit && emit('open', char)"
    @keydown.enter="!showEdit && emit('open', char)"
  >
    <div class="relative aspect-square overflow-hidden">
      <img :src="imageUrl(char.cover)" :alt="`角色 ${char.name} 封面`" loading="lazy" class="h-full w-full object-cover transition-transform duration-500 group-hover:rotate-1 group-hover:scale-110">
      <div class="absolute inset-0 from-black/0 via-black/0 to-black/60 bg-gradient-to-t transition-all duration-300" />
      <div class="absolute bottom-0 left-0 w-full p-3 pt-8 transition-transform duration-300 group-hover:translate-y-[-4px]">
        <div class="inline-flex items-center gap-1 rounded-full bg-card/20 px-2 py-0.5 backdrop-blur-sm">
          <el-icon :size="11" class="text-white">
            <Microphone />
          </el-icon>
          <span class="text-[11px] text-white font-medium">
            {{ char.cv?.name || '未知' }}
          </span>
        </div>
      </div>
    </div>
    <div class="p-3">
      <div class="mb-1 flex items-start justify-between gap-2">
        <div class="flex-1 truncate text-base text-main font-bold dark:text-white" :title="char.name">
          {{ char.name }}
        </div>
        <div class="shrink-0 rounded-full p-0.5">
          <el-icon v-if="char.gender === 'female'" :size="15" class="text-pink-400">
            <Female />
          </el-icon>
          <el-icon v-else-if="char.gender === 'male'" :size="15" class="text-primary">
            <Male />
          </el-icon>
        </div>
      </div>
      <p class="line-clamp-2 text-xs text-muted" v-html="char.summary || '暂无描述'" />
    </div>

    <div v-if="showEdit" class="character-container absolute right-2 top-2 z-10">
      <button
        class="z-10 h-10 w-10 flex items-center justify-center rounded-full bg-card/90 shadow-md transition-all hover:bg-primary hover:text-text"
        aria-label="编辑角色"
        @click="emit('edit')"
      >
        <Edit :size="14" />
      </button>
      <button
        class="delete-btn absolute top-0 h-10 w-10 flex items-center justify-center rounded-full bg-card/90 shadow-md transition-all hover:bg-error hover:text-text"
        aria-label="删除角色"
        @click="emit('remove')"
      >
        <Delete :size="14" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.character-container {
  overflow: visible;
}

.character-container .delete-btn {
  left: 0;
  opacity: 0;
  transform: translateY(-100%);
}

@media (hover: hover) {
  .character-container:hover .delete-btn {
    top: 44px;
    opacity: 1;
    transform: translateY(0);
  }
}

/* 触屏设备没有 hover，直接展示删除按钮 */
@media (hover: none) {
  .character-container .delete-btn {
    top: 44px;
    opacity: 1;
    transform: none;
  }
}
</style>
