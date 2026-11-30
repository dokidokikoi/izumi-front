<script setup lang="ts">
import { currentTheme, updateTheme } from '~/composables/useTheme'
import { useWsNotify } from '~/composables/useWsNotify'
// https://github.com/vueuse/head
// you can use this to manipulate the document head in any components,
// they will be rendered correctly in the html results with vite-ssg
useHead({
  title: 'Izumi',
  meta: [
    {
      name: 'description',
      content: 'Opinionated Vite Starter Template',
    },
  ],
  link: [
    {
      rel: 'icon',
      type: 'image/png',
      href: () => 'favicon-32x32.png',
    },
  ],
})

onMounted(() => {
  // 首屏由 index.html 的内联脚本提前应用主题，这里再同步一次并监听变化
  updateTheme()
  watch(currentTheme, () => updateTheme())
  useWsNotify().connect('')
})
</script>

<template>
  <RouterView />
</template>
