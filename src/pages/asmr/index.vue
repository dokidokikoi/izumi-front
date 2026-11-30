<script setup lang="ts">
import { FolderOpened, List, Refresh, RefreshLeft, Search, Upload } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox, ElNotification } from 'element-plus'
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { asmrApi, getAsmrLibraryRoots } from '~/apis/asmr'
import { useAsmrList } from '~/composables/useAsmrList'
import { useWsNotify } from '~/composables/useWsNotify'

const router = useRouter()
const { on } = useWsNotify()

const {
  filters,
  list,
  total,
  loading,
  initialLoading,
  hasMore,
  error,
  loadMoreError,
  tags,
  tagsLoading,
  tagsError,
  hasActiveFilters,
  orderOptions,
  init,
  searchNow,
  loadMore,
  resetFilters,
  refresh,
  loadTags,
} = useAsmrList()

const showImport = ref(false)
const importingAll = ref(false)
const loadAllPending = ref(false)

const sentinel = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | null = null
let fallbackTimer: ReturnType<typeof setTimeout> | undefined
let offWs: (() => void) | undefined

function scrollToTop() {
  document.querySelector('.mainRef')?.scrollTo({ top: 0, behavior: 'smooth' })
}

function submitSearch() {
  scrollToTop()
  searchNow()
}

function resetAndSearch() {
  scrollToTop()
  resetFilters()
}

// 筛选条件变化会重置列表，回到顶部
watch(
  () => [filters.staff, filters.full_text, filters.order_by, [...filters.tags]],
  () => {
    if (!initialLoading.value)
      scrollToTop()
  },
)

function setupObserver() {
  observer?.disconnect()
  observer = new IntersectionObserver((entries) => {
    if (entries[0]?.isIntersecting && hasMore.value && !loading.value)
      loadMore()
  }, { rootMargin: '400px' })
  if (sentinel.value)
    observer.observe(sentinel.value)
}

function handleLoadFinished() {
  if (!loadAllPending.value)
    return
  loadAllPending.value = false
  clearTimeout(fallbackTimer)
  // 等待后端任务状态落库后刷新
  setTimeout(() => {
    refresh()
    loadTags()
  }, 500)
}

function onImported() {
  showImport.value = false
  refresh()
  loadTags()
  scrollToTop()
  if (hasActiveFilters.value)
    ElMessage.info('导入完成；当前筛选条件下可能不显示新作品')
  else
    ElMessage.success('导入成功')
}

async function importAll() {
  if (importingAll.value)
    return

  const roots = await getAsmrLibraryRoots()
  if (!roots.length) {
    try {
      await ElMessageBox.confirm(
        '尚未配置 ASMR 库路径，请先在系统设置中添加 asmr_library 路径。',
        '提示',
        { confirmButtonText: '前往设置', cancelButtonText: '取消', type: 'info' },
      )
      router.push('/policy')
    }
    catch {}
    return
  }

  try {
    await ElMessageBox.confirm(
      `将扫描以下根目录的一级子文件夹并导入：${roots.join('、')}。导入会联网抓取数据，可能需要较长时间。`,
      '导入全部 ASMR',
      { confirmButtonText: '开始导入', cancelButtonText: '取消', type: 'warning' },
    )
  }
  catch {
    return
  }

  importingAll.value = true
  try {
    await asmrApi.loadAll()
    loadAllPending.value = true
    clearTimeout(fallbackTimer)
    fallbackTimer = setTimeout(() => {
      loadAllPending.value = false
      refresh()
      loadTags()
    }, 10 * 60 * 1000)
    ElNotification({
      title: '导入任务已开始',
      message: '可在任务中心查看进度，完成后本页会自动刷新。',
      type: 'success',
      duration: 8000,
      onClick: () => router.push('/task'),
    })
  }
  catch (err: any) {
    if (err?.isAxiosError)
      ElMessage.error('导入失败，请稍后重试')
  }
  finally {
    importingAll.value = false
  }
}

onMounted(async () => {
  await init()
  await nextTick()
  setupObserver()
  offWs = on(({ event }) => {
    if (event === 'info_file:load')
      handleLoadFinished()
  })
})

onBeforeUnmount(() => {
  observer?.disconnect()
  clearTimeout(fallbackTimer)
  offWs?.()
})
</script>

<template>
  <div class="mx-auto max-w-[1600px] px-4 py-6 lg:px-8 sm:px-6">
    <!-- 标题与操作 -->
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <h1 class="text-2xl text-main font-extrabold">
          ASMR 库
        </h1>
        <span class="rounded-full bg-input px-2.5 py-0.5 text-xs text-muted font-semibold">
          {{ total }}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <el-button v-if="loadAllPending" text :icon="List" @click="router.push('/task')">
          任务中心
        </el-button>
        <el-button :icon="FolderOpened" @click="showImport = true">
          导入单个
        </el-button>
        <el-button type="primary" :icon="Upload" :loading="importingAll" @click="importAll">
          导入全部
        </el-button>
        <el-button :icon="Refresh" circle :loading="loading" @click="refresh" />
      </div>
    </div>

    <!-- 筛选栏 -->
    <div class="z-30 mb-6 border border-base rounded-2xl bg-card p-4 shadow-sm md:sticky md:top-0">
      <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div class="xl:col-span-2">
          <label class="mb-1.5 block text-[10px] text-faint font-semibold tracking-widest uppercase">
            搜索
          </label>
          <el-input
            v-model="filters.keyword"
            clearable
            size="large"
            placeholder="作品标题 / RJ 号"
            :prefix-icon="Search"
            @keyup.enter="submitSearch"
            @clear="submitSearch"
          >
            <template #append>
              <el-button :icon="Search" @click="submitSearch">
                搜索
              </el-button>
            </template>
          </el-input>
        </div>

        <div>
          <label class="mb-1.5 block text-[10px] text-faint font-semibold tracking-widest uppercase">
            标签
          </label>
          <el-select
            v-model="filters.tags"

            clearable filterable multiple collapse-tags collapse-tags-tooltip
            placeholder="同时包含所选标签"
            class="w-full"
            size="large"
            :loading="tagsLoading"
          >
            <el-option v-for="tag in tags" :key="tag.id" :value="tag.id" :label="tag.name" />
          </el-select>
        </div>

        <div>
          <label class="mb-1.5 block text-[10px] text-faint font-semibold tracking-widest uppercase">
            声优
          </label>
          <el-input
            v-model="filters.staff"
            clearable
            size="large"
            placeholder="人员姓名（精确匹配）"
            @keyup.enter="submitSearch"
          />
        </div>
      </div>

      <div class="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-base pt-3">
        <el-switch v-model="filters.full_text" active-text="搜索简介" />

        <div class="flex items-center gap-2">
          <span class="text-xs text-muted">排序</span>
          <el-select v-model="filters.order_by" class="w-32" size="small">
            <el-option v-for="option in orderOptions" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>
        </div>

        <el-button v-if="hasActiveFilters" text :icon="RefreshLeft" @click="resetAndSearch">
          清除筛选
        </el-button>

        <span class="ml-auto text-xs text-faint">
          多选标签为同时包含（AND）；声优为精确姓名
        </span>
      </div>

      <div v-if="tagsError" class="mt-2 flex items-center gap-2 text-xs text-amber-500">
        <span>标签列表加载失败</span>
        <el-button link size="small" @click="loadTags">
          重试
        </el-button>
      </div>
    </div>

    <!-- 首屏骨架 -->
    <div
      v-if="initialLoading"
      class="grid grid-cols-1 gap-4 2xl:grid-cols-5 lg:grid-cols-4 md:grid-cols-3 sm:grid-cols-2 xl:grid-cols-4 sm:gap-5"
    >
      <div v-for="i in 18" :key="i" class="flex flex-col gap-3">
        <div class="aspect-[4/3] w-full animate-pulse rounded-xl from-gray-200 to-gray-300 bg-gradient-to-br dark:from-gray-800 dark:to-gray-700" />
        <div class="space-y-2">
          <div class="h-4 w-full animate-pulse rounded bg-gray-200 dark:bg-gray-800" />
          <div class="h-3 w-1/2 animate-pulse rounded bg-gray-200 dark:bg-gray-800" />
        </div>
      </div>
    </div>

    <!-- 首屏错误 -->
    <div
      v-else-if="error && !list.length"
      class="flex flex-col items-center border border-base rounded-2xl bg-card px-6 py-16 text-center"
    >
      <h3 class="mb-2 text-lg text-main font-semibold">
        ASMR 列表加载失败
      </h3>
      <p class="mb-5 text-sm text-muted">
        {{ error }}
      </p>
      <el-button type="primary" :icon="Refresh" @click="submitSearch">
        重试
      </el-button>
    </div>

    <!-- 空状态 -->
    <div
      v-else-if="!list.length"
      class="flex flex-col items-center border border-base rounded-2xl bg-card px-6 py-16 text-center"
    >
      <div class="mb-5 h-20 w-20 flex items-center justify-center rounded-full bg-input">
        <el-icon :size="34" class="text-faint">
          <Search />
        </el-icon>
      </div>
      <h3 class="mb-2 text-lg text-main font-semibold">
        {{ hasActiveFilters ? '没有找到相关 ASMR' : 'ASMR 库还是空的' }}
      </h3>
      <p class="mb-6 text-sm text-muted">
        {{ hasActiveFilters ? '尝试切换筛选条件或更换关键词' : '从本地目录导入 ASMR 作品，或配置 ASMR 库路径后导入全部' }}
      </p>
      <div class="flex flex-wrap items-center justify-center gap-2">
        <el-button v-if="hasActiveFilters" :icon="RefreshLeft" @click="resetAndSearch">
          清空筛选
        </el-button>
        <el-button :icon="FolderOpened" @click="showImport = true">
          导入单个
        </el-button>
        <el-button type="primary" :icon="Upload" :loading="importingAll" @click="importAll">
          导入全部
        </el-button>
      </div>
    </div>

    <!-- 作品网格 -->
    <div
      v-else
      class="grid grid-cols-1 gap-4 2xl:grid-cols-5 lg:grid-cols-4 md:grid-cols-3 sm:grid-cols-2 xl:grid-cols-4 sm:gap-5"
    >
      <AsmrCard v-for="asmr in list" :key="asmr.id" :asmr="asmr" />
    </div>

    <!-- 底部加载状态 -->
    <div ref="sentinel" class="mt-12 flex flex-col items-center justify-center gap-4 py-8">
      <div v-if="loading && !initialLoading" class="flex items-center gap-2 text-sm text-muted">
        <div class="relative h-4 w-4">
          <div class="absolute inset-0 animate-spin border-2 border-primary/30 rounded-full" />
          <div class="absolute inset-0 animate-spin border-2 border-transparent border-t-primary rounded-full" />
        </div>
        加载更多 ASMR...
      </div>

      <el-button v-else-if="loadMoreError" :icon="Refresh" @click="loadMore">
        加载失败，点击重试
      </el-button>

      <el-button v-else-if="hasMore && list.length" @click="loadMore">
        加载更多
      </el-button>

      <div v-else-if="list.length" class="flex items-center gap-4 text-xs text-faint tracking-[0.2em] uppercase">
        <span class="h-px w-14 from-transparent to-gray-300 bg-gradient-to-r dark:to-gray-700" />
        <span>已到底部</span>
        <span class="h-px w-14 from-transparent to-gray-300 bg-gradient-to-l dark:to-gray-700" />
      </div>
    </div>

    <AsmrImportDialog v-model:visible="showImport" @imported="onImported" />
  </div>
</template>
