<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import { navItems } from '~/config/nav' // 自己的菜单配置文件

// Props
const props = defineProps({
  isOpen: {
    type: Boolean,
    required: true,
  },
  collapsed: {
    type: Boolean,
    required: true,
  },
  closeSidebar: {
    type: Function as PropType<(event: MouseEvent) => void>,
    required: false,
    default: () => {},
  },
})

const isLargeScreen = useMediaQuery('(min-width: 768px)')
// 移动端始终保持完整菜单，不使用折叠态
const effectiveCollapsed = computed(() => isLargeScreen.value && props.collapsed)
</script>

<template>
  <!-- 移动端遮罩 -->
  <div
    v-if="props.isOpen && !isLargeScreen"
    class="fixed inset-0 z-[110] bg-black/40 md:hidden"
    @click="props.closeSidebar"
  />

  <aside
    v-if="props.isOpen || isLargeScreen"
    class="fixed inset-y-0 left-0 z-[120] w-[min(80vw,18rem)] flex flex-col bg-white p-3 shadow-xl transition-all duration-200 md:static md:z-auto md:h-full dark:bg-gray-900 md:p-2"
    :class="[
      effectiveCollapsed ? 'md:w-18' : 'md:w-54',
    ]"
  >
    <!-- 移动端标题与关闭 -->
    <div class="mb-2 flex items-center justify-between px-2 md:hidden">
      <span class="text-lg text-main font-900">Izumi</span>
      <button
        class="rounded p-2 text-muted transition hover:bg-gray-100 hover:text-main dark:hover:bg-gray-800"
        aria-label="关闭菜单"
        @click="props.closeSidebar"
      >
        <div i-carbon-close class="h-5 w-5" />
      </button>
    </div>

    <nav class="min-h-0 flex flex-col gap-1 overflow-x-hidden overflow-y-auto">
      <template v-for="(item, index) in navItems" :key="item.name || item.path || index">
        <!-- 分割线 -->
        <div
          v-if="item.divider"
          class="my-1 border-t-2 border-gray-200 dark:border-gray-700" :class="[
            effectiveCollapsed ? 'mx-auto w-1/2' : 'mx-0 w-full',
          ]"
          style="margin: 10px auto;"
        />

        <!-- 菜单项 -->
        <RouterLink
          v-else-if="item.path && !item.external"
          :to="item.path"
          class="group relative z-10 flex items-center gap-3 rounded p-2.5 transition-all duration-200 hover:bg-gray-100 md:p-2 hover:text-primary hover:text-primary dark:hover:bg-gray-800"
          :class="[
            effectiveCollapsed ? 'justify-center' : 'gap-3',
          ]"
          :title="effectiveCollapsed ? item.name : undefined"
          :aria-label="item.name"
          active-class="bg-gray-100 dark:bg-gray-800 font-semibold"
          @click="props.closeSidebar"
        >
          <div :class="item.icon" class="z-20 h-6 w-6" />

          <!-- 正常折叠文字隐藏 -->
          <span
            v-if="!effectiveCollapsed"
            class="truncate transition-all duration-200"
          >
            {{ item.name }}
          </span>
        </RouterLink>

        <!-- 外部链接 -->
        <a
          v-else-if="item.path && item.external"
          :href="item.path"
          target="_blank"
          rel="noopener"
          class="group relative z-10 flex items-center gap-3 rounded p-2.5 transition-all duration-200 hover:bg-gray-100 md:p-2 hover:text-primary hover:text-primary dark:hover:bg-gray-800"
          :class="[
            effectiveCollapsed ? 'justify-center' : 'gap-3',
          ]"
          :title="effectiveCollapsed ? item.name : undefined"
          :aria-label="item.name"
          @click="props.closeSidebar"
        >
          <div :class="item.icon" class="z-20 h-6 w-6" />

          <span v-if="!effectiveCollapsed" class="truncate">{{ item.name }}</span>
        </a>
      </template>
    </nav>
  </aside>
</template>

<style scoped>
</style>
