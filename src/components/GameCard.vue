<script setup lang="ts">
import type { Game } from '~/types'
import { Calendar, Loading, PictureFilled } from '@element-plus/icons-vue'
import { ref } from 'vue'
import { imageUrl } from '~/utils/image'

defineProps<{
  game: Partial<Game>
}>()

// 图片状态管理
const isImageLoaded = ref(false)
const isImageError = ref(false)

function handleImageLoad() {
  isImageLoaded.value = true
}

function handleImageError() {
  isImageError.value = true
  isImageLoaded.value = true // 错误也算加载结束，用于移除骨架屏
}
</script>

<template>
  <div class="group cursor-pointer overflow-hidden border border-base rounded-2xl bg-card shadow-sm transition-all duration-300 hover:border-primary/30 hover:shadow-xl hover:-translate-y-1">
    <!-- 封面 -->
    <div class="relative aspect-[9/12] w-full overflow-hidden bg-input">
      <!-- 骨架屏/占位背景 -->
      <div
        v-if="!isImageLoaded || isImageError"
        class="absolute inset-0 z-10 flex items-center justify-center bg-input"
      >
        <div v-if="!isImageLoaded && !isImageError" class="animate-pulse">
          <Loading class="h-8 w-8 animate-spin text-faint" />
        </div>

        <div v-else class="flex flex-col items-center p-4 text-center text-faint">
          <PictureFilled class="mb-2 h-8 w-8" />
          <span class="w-full truncate text-xs">{{ game.name }}</span>
        </div>
      </div>

      <!-- 真实图片 -->
      <img
        v-if="!isImageError && game.cover"
        :src="imageUrl(game.cover)"
        :alt="game.name"
        loading="lazy"
        class="block h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        :class="{ 'opacity-0': !isImageLoaded, 'opacity-100': isImageLoaded }"
        @load="handleImageLoad"
        @error="handleImageError"
      >

      <div v-else-if="!game.cover" class="h-full w-full flex items-center justify-center bg-input text-faint">
        <span class="text-xs">No Cover</span>
      </div>

      <!-- 底部渐变承载徽章 -->
      <div class="pointer-events-none absolute inset-x-0 bottom-0 h-20 from-black/65 to-transparent bg-gradient-to-t" />

      <!-- 发售日期 -->
      <div class="pointer-events-none absolute right-2 top-2 z-10 flex items-center gap-1 rounded-lg bg-black/50 px-2 py-1 text-[11px] text-white/90 font-medium backdrop-blur-sm">
        <el-icon :size="11">
          <Calendar />
        </el-icon>
        <span>{{ game.issue_date?.slice(0, 10) || '-' }}</span>
      </div>

      <!-- 类型 -->
      <div class="pointer-events-none absolute bottom-2 left-2 z-10">
        <span class="max-w-[calc(100%-16px)] truncate rounded-md bg-white/15 px-2 py-0.5 text-[11px] text-white/95 font-medium backdrop-blur-sm">
          {{ game.category?.name || '未分类' }}
        </span>
      </div>
    </div>

    <!-- 信息 -->
    <div class="p-3">
      <h3 class="line-clamp-2 text-sm text-main font-semibold leading-snug transition-colors group-hover:text-primary" :title="game.name">
        {{ game.name }}
      </h3>
      <div class="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted">
        <span class="truncate">{{ game.brands?.[0]?.name || '未知厂商' }}</span>
        <span v-if="game.issue_date" class="shrink-0">{{ game.issue_date.slice(0, 4) }}</span>
      </div>
    </div>
  </div>
</template>
