<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import { ElNotification } from 'element-plus'
import { useWsNotify } from '~/composables/useWsNotify'
import { useAsmrPlayerStore } from '~/stores/asmrPlayer'
import { bookScanMessage } from '~/utils/book'

const { on } = useWsNotify()
const asmrPlayer = useAsmrPlayerStore()
const isWide = useMediaQuery('(min-width: 640px)')
const isSidebarOpen = ref(false) // 移动端
const isCollapsed = ref(false) // 折叠状态

// 从 localStorage 恢复
onMounted(() => {
  const saved = localStorage.getItem('sidebar-collapsed')
  if (saved !== null) {
    isCollapsed.value = saved === 'true'
  }

  on(({ event, data }) => {
    if (event === 'scraper:autoscrap' || event === 'info_file:download' || event === 'info_file:load') {
      ElNotification({
        // 部分任务（如 load/loadAll）完成事件不带 message
        title: data.message || (data.success ? '任务完成' : '任务失败'),
        type: data.success ? 'success' : 'error',
        duration: 10000,
        position: 'top-right',
      })
    }
    if (event === 'book:load') {
      ElNotification({
        title: data.success ? '书籍导入完成' : '书籍导入失败',
        message: bookScanMessage(data.message) || (data.success ? '任务完成' : '任务失败'),
        type: data.success ? 'success' : 'error',
        duration: 10000,
        position: 'top-right',
      })
    }
  })
})

// 监听并保存
watch(isCollapsed, (val) => {
  localStorage.setItem('sidebar-collapsed', String(val))
})

const toggleSidebar = () => (isSidebarOpen.value = !isSidebarOpen.value)
const closeSidebar = () => (isSidebarOpen.value = false)
const toggleCollapse = () => (isCollapsed.value = !isCollapsed.value)
</script>

<template>
  <div class="h-screen flex flex-col overflow-hidden">
    <TheHeader
      class="shrink-0"
      @toggle-sidebar="toggleSidebar"
      @toggle-collapse="toggleCollapse"
    />

    <div class="min-h-0 flex flex-1">
      <TheSidebar :is-open="isSidebarOpen" :collapsed="isCollapsed" :close-sidebar="closeSidebar" />

      <main class="min-w-0 flex-1 bg-page">
        <div class="mainRef h-full w-full overflow-auto text-left">
          <router-view />
        </div>
      </main>
    </div>

    <!-- 全局播放器：悬浮在右下角，路由切换后继续播放 -->
    <AsmrMiniPlayer v-if="asmrPlayer.hasSession" />

    <el-backtop
      target=".mainRef"
      :right="asmrPlayer.hasSession && isWide ? 356 : 80"
      :bottom="asmrPlayer.hasSession && !isWide ? 520 : 60"
      z-100
    />
  </div>
</template>

<style>
input::-webkit-input-placeholder {
  color: rgba(var(--c-text-muted), 0.8) !important;
}
</style>
