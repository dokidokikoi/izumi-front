<script setup lang="ts">
import type { Asmr } from '~/types'
import { Loading, PictureFilled } from '@element-plus/icons-vue'
import { computed, ref } from 'vue'
import {
  asmrTitle,
  cvNames,
  formatDuration,
  formatPrice,
  formatSaleCount,
  isAdult,
  sumSales,
} from '~/utils/asmr'
import { imageUrl } from '~/utils/image'

const props = defineProps<{
  asmr: Asmr
}>()

const isImageLoaded = ref(false)
const isImageError = ref(false)

const title = computed(() => asmrTitle(props.asmr))
const circle = computed(() => props.asmr.brand?.name?.trim() || '')
// 标题回退到社团名时不再重复展示
const circleLine = computed(() => (circle.value !== title.value ? circle.value : ''))
const rating = computed(() => (props.asmr.rate > 0 ? props.asmr.rate.toFixed(1) : ''))
const price = computed(() => formatPrice(props.asmr.price, props.asmr.currency))
const duration = computed(() => formatDuration(props.asmr.duration))
const adult = computed(() => isAdult(props.asmr.age_category))
const sales = computed(() => formatSaleCount(sumSales(props.asmr.works)))
const tags = computed(() => (props.asmr.tags ?? []).filter(tag => tag.name))
const visibleTags = computed(() => tags.value.slice(0, 3))
const extraTagCount = computed(() => Math.max(tags.value.length - visibleTags.value.length, 0))
const cvs = computed(() => cvNames(props.asmr.staff))
const visibleCvs = computed(() => cvs.value.slice(0, 2))
const extraCvCount = computed(() => Math.max(cvs.value.length - visibleCvs.value.length, 0))

function handleImageLoad() {
  isImageLoaded.value = true
}

function handleImageError() {
  isImageError.value = true
  isImageLoaded.value = true
}
</script>

<template>
  <RouterLink
    :to="`/asmr/${asmr.id}`"
    class="group block overflow-hidden border border-base rounded-2xl bg-card text-left shadow-sm transition-all duration-300 hover:border-primary/30 hover:shadow-xl hover:-translate-y-1"
  >
    <!-- 封面 -->
    <div class="relative aspect-[4/3] w-full overflow-hidden bg-input">
      <!-- 骨架 / 错误占位 -->
      <div
        v-if="!isImageLoaded || isImageError"
        class="absolute inset-0 flex items-center justify-center bg-input"
      >
        <div v-if="!isImageLoaded && !isImageError" class="animate-pulse">
          <Loading class="h-8 w-8 animate-spin text-faint" />
        </div>
        <div v-else class="flex flex-col items-center p-4 text-center text-faint">
          <PictureFilled class="mb-2 h-8 w-8" />
          <span class="line-clamp-2 text-xs">{{ title }}</span>
        </div>
      </div>

      <!-- 图片 -->
      <img
        v-if="!isImageError && asmr.cover"
        :src="imageUrl(asmr.cover)"
        :alt="title"
        loading="lazy"
        referrerpolicy="no-referrer"
        class="block h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        :class="{ 'opacity-0': !isImageLoaded, 'opacity-100': isImageLoaded }"
        @load="handleImageLoad"
        @error="handleImageError"
      >
      <div v-else-if="!asmr.cover" class="h-full w-full flex items-center justify-center bg-input text-faint">
        <span class="text-xs">No Cover</span>
      </div>

      <!-- 顶部徽章 -->
      <div class="absolute inset-x-2 top-2 z-10 flex items-start justify-between">
        <span
          v-if="adult"
          class="rounded-lg from-rose-500 to-red-600 bg-gradient-to-r px-2 py-0.5 text-[10px] text-white font-bold tracking-wide shadow-lg shadow-rose-500/20"
        >
          18+
        </span>
        <span
          v-if="duration"
          class="ml-auto inline-flex items-center gap-1 rounded-lg bg-black/50 px-2 py-0.5 text-[11px] text-white/90 font-medium backdrop-blur-sm"
        >
          <i class="i-carbon-time text-[11px]" />
          {{ duration }}
        </span>
      </div>

      <!-- 底部价格 / 评分 -->
      <div class="absolute inset-x-0 bottom-0 z-10 flex items-end justify-between from-black/75 via-black/25 to-transparent bg-gradient-to-t px-3 pb-2 pt-8">
        <span
          v-if="price"
          class="rounded-md bg-white/15 px-2 py-0.5 text-[11px] text-white font-semibold backdrop-blur-sm"
        >
          {{ price }}
        </span>
        <span
          v-if="rating"
          class="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 text-[11px] text-white font-semibold backdrop-blur-sm"
        >
          <i class="i-carbon-star-filled text-[11px] text-amber-300" />
          {{ rating }}
          <span v-if="asmr.rate_cnt > 0" class="text-white/70">({{ asmr.rate_cnt }})</span>
        </span>
      </div>
    </div>

    <!-- 信息 -->
    <div class="p-3">
      <h3
        class="line-clamp-2 text-sm text-main font-semibold leading-snug transition-colors group-hover:text-primary"
        :title="title"
      >
        {{ title }}
      </h3>

      <p v-if="circleLine" class="mt-1 flex items-center gap-1 text-xs text-muted">
        <i class="i-carbon-circle-dash h-3 w-3 shrink-0 text-faint" />
        <span class="truncate">{{ circleLine }}</span>
      </p>

      <div v-if="sales || visibleCvs.length" class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
        <span v-if="sales" class="inline-flex items-center gap-1">
          <i class="i-carbon-shopping-cart text-[11px]" />
          销量 {{ sales }}
        </span>
        <span v-if="visibleCvs.length" class="min-w-0 inline-flex items-center gap-1">
          <i class="i-carbon-microphone shrink-0 text-[11px]" />
          <span class="truncate">CV {{ visibleCvs.join('、') }}<span v-if="extraCvCount"> +{{ extraCvCount }}</span></span>
        </span>
      </div>

      <div v-if="visibleTags.length" class="mt-2 flex flex-wrap items-center gap-1">
        <span
          v-for="tag in visibleTags"
          :key="tag.id"
          class="max-w-full truncate rounded-md bg-primary/8 px-1.5 py-0.5 text-[10px] text-primary/80"
        >
          {{ tag.name }}
        </span>
        <span v-if="extraTagCount" class="text-[10px] text-muted">+{{ extraTagCount }}</span>
      </div>
    </div>
  </RouterLink>
</template>
