<script setup lang="ts">
import type { ListTaskReq, Task, TaskStatus, TaskType } from '~/types'
import { computed, ref } from 'vue'
import { taskApi } from '~/apis/game'
import { useWsNotify } from '~/composables/useWsNotify'

const { on, wsState } = useWsNotify()
// --- 1. 状态管理 ---
const activeTab = ref<TaskType | 'all'>('all')
const taskTabs: { value: TaskType | 'all', label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'download', label: '下载' },
  { value: 'load', label: '导入' },
  { value: 'scrap', label: '刮削' },
]
const typeLabels: Record<string, string> = {
  scrap: '刮削',
  detect_scrap: '自动刮削',
  load: '目录导入',
  asmr_load: 'ASMR 导入',
  comic_load: '漫画导入',
  comic_scrap: '漫画刮削',
  book_load: '书籍导入',
  download: '下载',
}
const tabTypeGroups: Record<string, TaskType[]> = {
  download: ['download'],
  load: ['load', 'asmr_load', 'comic_load', 'book_load'],
  scrap: ['scrap', 'detect_scrap', 'comic_scrap'],
}
const req = ref<ListTaskReq>({
  type: '',
  status: '',
  page: 1,
  page_size: 10,
})
const taskList = ref<Task[]>([])

// --- 2. 计算属性：根据 Tab 筛选任务 ---
const filteredTasks = computed(() => {
  if (activeTab.value === 'all')
    return taskList.value
  const types = tabTypeGroups[activeTab.value] ?? [activeTab.value]
  return taskList.value.filter(t => types.includes(t.type))
})

async function loadTasks() {
  const res = await taskApi.list(req.value)
  taskList.value = res.data.list ?? []
  for (const task of taskList.value) {
    if (task.state === 'canceled' || task.state === 'failed' || task.state === 'done') {
      task.progress = 100
    }
  }
}

onMounted(() => {
  void loadTasks()
})

// --- 4. 视觉辅助函数 ---
// 获取类型对应的渐变色背景和图标
function getTypeStyle(type: TaskType) {
  switch (type) {
    case 'scrap':
    case 'detect_scrap':
    case 'comic_scrap':
      return { bg: 'bg-primary/10 text-primary', icon: 'i-carbon-shopping-cart-arrow-down', gradient: 'from-primary to-hover' }
    case 'load':
    case 'asmr_load':
    case 'comic_load':
    case 'book_load':
      return { bg: 'bg-success/10 text-success', icon: 'i-carbon-upload', gradient: 'from-primary to-hover' }
    case 'download': return { bg: 'bg-warning/10 text-warning', icon: 'i-carbon-download', gradient: 'from-warning to-error' }
    default: return { bg: 'bg-input text-muted', icon: 'i-carbon-document', gradient: 'from-faint to-input' }
  }
}

function taskTitle(task: Task) {
  const name = task.param?.name?.trim()
  if (name)
    return name
  if (task.type === 'comic_scrap') {
    if (task.state === 'done' && task.result)
      return task.result
    return task.param?.comic_id ? `漫画刮削 #${task.param.comic_id}` : '漫画刮削'
  }
  if (task.type === 'comic_load' || task.type === 'asmr_load' || task.type === 'book_load') {
    const path = task.param?.path?.trim()
    const base = path ? path.split(/[/\\]/).filter(Boolean).pop() : ''
    return base ? `${typeLabels[task.type]} · ${base}` : typeLabels[task.type]
  }
  return `${typeLabels[task.type] || '后台'}任务`
}

// 获取状态对应的 Badge 样式
function getStatusBadge(status: TaskStatus) {
  switch (status) {
    case 'running': return 'bg-primary/8 text-primary ring-primary/30'
    case 'done': return 'bg-success/10 text-success ring-success/20'
    case 'failed': return 'bg-error/10 text-error ring-error/20'
    default: return 'bg-page text-muted ring-base'
  }
}

on(({ event, data }) => {
  if (
    event === 'scraper:autoscraping'
    || event === 'info_file:downloading'
    || event === 'info_file:loading'
    || event === 'comic:loading'
    || event === 'comic:scraping'
    || event === 'book:loading'
  ) {
    const idx = taskList.value.findIndex(task => task.id === data.data.task_id)
    if (idx >= 0) {
      const total = Number(data.data.total) || 0
      const done = Number(data.data.proccess) || 0
      taskList.value[idx].progress = total > 0 ? Math.round(done / total * 100) : 0
    }
  }

  // 异步任务完成后刷新列表，拿到最新状态与结果
  if (
    event === 'comic:load'
    || event === 'comic:scrap'
    || event === 'book:load'
    || event === 'info_file:load'
    || event === 'scraper:autoscrap'
  ) {
    setTimeout(() => void loadTasks(), 500)
  }
})
</script>

<template>
  <div class="mx-auto max-w-5xl p-4 pb-24 text-main md:p-6">
    <!-- 顶部标题 -->
    <div class="mb-8 flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-3">
        <div class="h-11 w-11 flex shrink-0 items-center justify-center rounded-2xl from-primary to-hover bg-gradient-to-br text-text shadow-lg shadow-primary/20">
          <div i-carbon-task class="h-5 w-5" />
        </div>
        <div>
          <h1 class="text-2xl text-main font-extrabold sm:text-3xl">
            任务中心
          </h1>
          <p class="text-sm text-muted">
            任务运行进展
          </p>
        </div>
      </div>
      <div class="flex items-center gap-2 text-sm">
        <span :class="wsState === 1 ? 'bg-success' : 'bg-error'" class="h-2 w-2 rounded-full" />
        <span class="text-muted">{{ wsState === 1 ? '已连接' : '未连接' }}</span>
      </div>
    </div>

    <!-- Tabs 切换 -->
    <div class="mb-6 flex flex-wrap gap-x-4 gap-y-1 border-b border-base">
      <button
        v-for="tab in taskTabs" :key="tab.value"
        class="py-2 text-sm transition-colors"
        :class="activeTab === tab.value ? 'border-b-2 border-primary text-primary font-medium' : 'text-muted hover:text-hover'"
        @click="activeTab = tab.value"
      >
        {{ tab.label }}
      </button>
    </div>

    <!-- 任务列表容器 -->
    <TransitionGroup
      name="list"
      tag="div"
      class="space-y-4"
    >
      <div
        v-for="task in filteredTasks"
        :key="task.id"
        class="group relative overflow-hidden border border-base rounded-2xl bg-card p-4 shadow-sm transition-all duration-300 sm:p-5 hover:shadow-primary/10 hover:shadow-xl hover:-translate-y-1 dark:hover:shadow-black/30"
      >
        <!-- 卡片内容布局 -->
        <div class="relative z-10 flex items-start gap-3 sm:items-center sm:gap-4">
          <!-- 1. 图标区域 -->
          <div
            class="h-12 w-12 flex shrink-0 items-center justify-center rounded-2xl text-xl shadow-inner transition-colors duration-300 sm:h-14 sm:w-14 sm:text-2xl"
            :class="getTypeStyle(task.type).bg"
          >
            <div :class="getTypeStyle(task.type).icon" />
          </div>

          <!-- 2. 信息区域 -->
          <div class="min-w-0 flex-1">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0 flex-1">
                <h3 class="truncate text-base text-main font-bold">
                  {{ taskTitle(task) }}
                </h3>
                <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                  <span class="rounded bg-input px-1.5 py-0.5 text-[10px] font-medium">{{ typeLabels[task.type] || '任务' }}</span>
                  <span class="font-mono">#{{ task.id }}</span>
                  <!-- <span v-if="task.speed && task.status === 'running'" class="flex items-center gap-1 text-primary font-medium">
                      <div class="i-carbon-flash animate-pulse" />
                      {{ task.speed }}
                    </span> -->
                </div>
              </div>

              <!-- 状态徽章 -->
              <div
                class="ml-2 shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold tracking-wider uppercase ring-1 ring-inset"
                :class="getStatusBadge(task.state)"
              >
                {{ task.state }}
              </div>
            </div>

            <!-- 3. 进度条区域 -->
            <div class="mt-4 flex items-center gap-3">
              <div class="relative h-2.5 flex-1 overflow-hidden rounded-full bg-input">
                <!-- 实际进度 -->
                <div
                  class="absolute left-0 top-0 h-full rounded-full transition-all duration-500 ease-out"
                  :class="[
                    task.state === 'failed' ? 'bg-error' : `bg-gradient-to-r ${getTypeStyle(task.type).gradient}`,
                  ]"
                  :style="{ width: `${task.progress}%` }"
                >
                  <!-- 运行中的流光特效 -->
                  <div
                    v-if="task.state === 'running'"
                    class="animate-shimmer absolute inset-0 from-transparent via-white/30 to-transparent bg-gradient-to-r"
                    style="background-size: 200% 100%;"
                  />
                </div>
              </div>
              <span class="w-10 text-right text-xs text-main font-bold">
                {{ task.progress }}%
              </span>
            </div>
          </div>
        </div>

        <!-- 错误信息 (仅失败显示) -->
        <div v-if="task.result && task.state === 'failed'" class="mt-3 flex items-start gap-2 rounded-lg bg-error/10 p-2 text-xs text-error font-medium">
          <div class="i-carbon-warning-filled mt-0.5 shrink-0" />
          <span class="min-w-0 break-words">{{ task.result }}</span>
        </div>
      </div>
    </TransitionGroup>

    <!-- 空状态 -->
    <div v-if="!filteredTasks.length" class="flex flex-col items-center justify-center border border-base rounded-2xl border-dashed bg-card/60 px-6 py-16 text-center text-muted">
      <div i-carbon-task class="mb-3 h-10 w-10 text-faint" />
      <p class="text-sm">
        暂无任务
      </p>
    </div>
  </div>
</template>

<style scoped>
/* 列表动画 */
.list-enter-active,
.list-leave-active {
  transition: all 0.4s ease;
}
.list-enter-from,
.list-leave-to {
  opacity: 0;
  transform: translateY(20px) scale(0.95);
}

/* 流光动画定义 */
@keyframes shimmer {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(100%);
  }
}
.animate-shimmer {
  animation: shimmer 1.5s infinite linear;
}
</style>
