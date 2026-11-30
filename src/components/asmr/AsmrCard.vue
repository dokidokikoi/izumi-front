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
  <RouterLink :to="`/asmr/${asmr.id}`" class="group block text-left">
    <!-- 封面区域 -->
    <div
      class="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-white shadow-md ring-1 ring-black/5 transition-all duration-300 dark:bg-gray-900 group-hover:shadow-xl dark:ring-white/10 group-hover:ring-indigo-500/50 group-hover:-translate-y-1.5"
    >
      <div class="relative h-full w-full">
        <!-- 骨架屏 / 错误占位 -->
        <div
          v-if="!isImageLoaded || isImageError"
          class="absolute inset-0 z-10 flex items-center justify-center bg-gray-100 dark:bg-gray-900"
        >
          <div v-if="!isImageLoaded && !isImageError" class="animate-pulse">
            <Loading class="h-8 w-8 animate-spin text-gray-400 dark:text-gray-600" />
          </div>

          <div v-else class="flex flex-col items-center p-4 text-center text-gray-400 dark:text-gray-500">
            <PictureFilled class="mb-2 h-8 w-8" />
            <span class="line-clamp-2 text-xs">{{ title }}</span>
          </div>
        </div>

        <!-- 真实图片 -->
        <img
          v-if="!isImageError && asmr.cover"
          :src="imageUrl(asmr.cover)"
          :alt="title"
          loading="lazy"
          referrerpolicy="no-referrer"
          class="block h-full w-full object-cover"
          :class="{ 'opacity-0': !isImageLoaded, 'opacity-100': isImageLoaded }"
          @load="handleImageLoad"
          @error="handleImageError"
        >
        <div v-else-if="!asmr.cover" class="h-full w-full flex items-center justify-center bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-500">
          <span class="text-xs">No Cover</span>
        </div>
      </div>

      <!-- 18+ 徽章 -->
      <span
        v-if="adult"
        class="absolute left-2 top-2 z-10 rounded-md bg-rose-600/90 px-1.5 py-0.5 text-[11px] text-white font-bold tracking-wide backdrop-blur-sm"
      >
        18+
      </span>

      <!-- 时长 -->
      <span
        v-if="duration"
        class="absolute right-2 top-2 z-10 flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[11px] text-white/90 font-medium backdrop-blur-sm"
      >
        <i class="i-carbon-time text-[11px]" />
        {{ duration }}
      </span>

      <!-- 价格 -->
      <span
        v-if="price"
        class="absolute bottom-2 left-2 z-10 rounded-full bg-black/55 px-2 py-0.5 text-[11px] text-white/90 font-medium backdrop-blur-sm"
      >
        {{ price }}
      </span>

      <!-- 评分 -->
      <span
        v-if="rating"
        class="absolute bottom-2 right-2 z-10 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] text-white/90 font-medium backdrop-blur-sm"
      >
        <i class="i-carbon-star-filled text-[11px] text-amber-300" />
        {{ rating }}
        <span v-if="asmr.rate_cnt > 0" class="text-white/70">({{ asmr.rate_cnt }})</span>
      </span>
    </div>

    <!-- 信息区域 -->
    <div class="mt-2 px-0.5">
      <h3
        class="line-clamp-2 text-sm text-gray-800 font-medium dark:text-gray-200"
        :title="title"
      >
        {{ title }}
      </h3>

      <p v-if="circleLine" class="mt-0.5 truncate text-xs text-muted" :title="circleLine">
        {{ circleLine }}
      </p>

      <!-- 销量 / 标签 / CV（后端补全 works/tags/staff 后自动出现） -->
      <div v-if="sales" class="mt-1 flex items-center gap-1 text-[11px] text-muted">
        <i class="i-carbon-shopping-cart text-[11px]" />
        <span>销量 {{ sales }}</span>
      </div>

      <div v-if="visibleTags.length" class="mt-1 flex flex-wrap items-center gap-1">
        <span
          v-for="tag in visibleTags"
          :key="tag.id"
          class="max-w-full truncate rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-500 dark:bg-gray-800 dark:text-gray-400"
        >
          {{ tag.name }}
        </span>
        <span v-if="extraTagCount" class="text-[11px] text-faint">+{{ extraTagCount }}</span>
      </div>

      <p v-if="visibleCvs.length" class="mt-1 truncate text-[11px] text-muted">
        <span class="font-medium">CV</span>
        {{ visibleCvs.join('、') }}<span v-if="extraCvCount"> +{{ extraCvCount }}</span>
      </p>
    </div>
  </RouterLink>
</template>
