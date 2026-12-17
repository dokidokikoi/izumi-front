<script setup lang="ts">
import {
  Filter,
  FolderOpened,
  Headset,
  List,
  PriceTag,
  Refresh,
  RefreshLeft,
  Search,
  Sort,
  Upload,
  User,
} from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox, ElNotification } from 'element-plus'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { asmrApi, getAsmrLibraryRoots } from '~/apis/asmr'
import { useAsmrList } from '~/composables/useAsmrList'
import { useWsNotify } from '~/composables/useWsNotify'
import { restoreMainScroll } from '~/utils/scrollRestore'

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

const activeFilterCount = computed(() => {
  let count = 0
  if (filters.keyword.trim())
    count++
  count += filters.tags.length
  if (filters.staff.trim())
    count++
  if (filters.full_text)
    count++
  if (filters.order_by !== 'id desc')
    count++
  return count
})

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
  const restoreTop = await init()
  await nextTick()
  if (restoreTop != null)
    restoreMainScroll(restoreTop)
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
    <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <div class="asmr-gradient h-11 w-11 flex shrink-0 items-center justify-center rounded-2xl text-text shadow-lg shadow-primary/20">
          <el-icon :size="22">
            <Headset />
          </el-icon>
        </div>
        <div>
          <div class="flex items-center gap-2">
            <h1 class="text-2xl text-main font-extrabold tracking-tight">
              ASMR 库
            </h1>
            <span class="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs text-primary font-semibold">
              {{ total }}
            </span>
          </div>
          <p class="mt-0.5 text-xs text-muted">
            本地音声作品、字幕与文件管理
          </p>
        </div>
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
    <div class="z-30 mb-6 border border-base rounded-2xl bg-card/90 shadow-sm backdrop-blur md:sticky md:top-0">
      <div class="flex flex-wrap items-center gap-2 border-b border-base bg-page/40 px-4 py-3">
        <div class="h-6 w-6 flex items-center justify-center rounded-lg bg-primary/10 text-primary">
          <el-icon :size="14">
            <Filter />
          </el-icon>
        </div>
        <span class="text-sm text-main font-semibold">筛选</span>
        <span v-if="activeFilterCount" class="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary font-semibold">
          {{ activeFilterCount }}
        </span>
        <el-button v-if="hasActiveFilters" text size="small" :icon="RefreshLeft" class="ml-auto" @click="resetAndSearch">
          清除筛选
        </el-button>
      </div>

      <div class="p-4">
        <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div class="xl:col-span-2">
            <label class="mb-1.5 flex items-center gap-1 text-[10px] text-muted font-semibold tracking-widest uppercase">
              <el-icon :size="11"><Search /></el-icon>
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
            <label class="mb-1.5 flex items-center gap-1 text-[10px] text-muted font-semibold tracking-widest uppercase">
              <el-icon :size="11"><PriceTag /></el-icon>
              标签
            </label>
            <el-select
              v-model="filters.tags"
              clearable filterable collapse-tags collapse-tags-tooltip multiple
              placeholder="同时包含所选标签"
              class="w-full"
              size="large"
              :loading="tagsLoading"
            >
              <template #prefix>
                <el-icon><PriceTag /></el-icon>
              </template>
              <el-option v-for="tag in tags" :key="tag.id" :value="tag.id" :label="tag.name" />
            </el-select>
          </div>

          <div>
            <label class="mb-1.5 flex items-center gap-1 text-[10px] text-muted font-semibold tracking-widest uppercase">
              <el-icon :size="11"><User /></el-icon>
              声优
            </label>
            <el-input
              v-model="filters.staff"
              clearable
              size="large"
              placeholder="人员姓名（精确匹配）"
              :prefix-icon="User"
              @keyup.enter="submitSearch"
            />
          </div>
        </div>

        <div class="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-base pt-3">
          <el-switch v-model="filters.full_text" active-text="搜索简介" />

          <div class="flex items-center gap-2">
            <span class="flex items-center gap-1 text-xs text-muted">
              <el-icon :size="12"><Sort /></el-icon>
              排序
            </span>
            <el-select v-model="filters.order_by" class="w-32" size="small">
              <el-option v-for="option in orderOptions" :key="option.value" :label="option.label" :value="option.value" />
            </el-select>
          </div>

          <span class="ml-auto text-xs text-muted">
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
    </div>

    <!-- 首屏骨架 -->
    <div
      v-if="initialLoading"
      class="grid grid-cols-1 gap-4 2xl:grid-cols-5 lg:grid-cols-4 md:grid-cols-3 sm:grid-cols-2 xl:grid-cols-4 sm:gap-5"
    >
      <div v-for="i in 18" :key="i" class="overflow-hidden border border-base rounded-2xl bg-card shadow-sm">
        <div class="aspect-[4/3] w-full animate-pulse from-input to-strong/60 bg-gradient-to-br" />
        <div class="p-3 space-y-2">
          <div class="h-4 w-full animate-pulse rounded bg-input" />
          <div class="h-3 w-2/3 animate-pulse rounded bg-input" />
          <div class="h-3 w-1/2 animate-pulse rounded bg-input" />
        </div>
      </div>
    </div>

    <!-- 首屏错误 -->
    <div
      v-else-if="error && !list.length"
      class="flex flex-col items-center border border-base rounded-2xl from-card to-page bg-gradient-to-b px-6 py-16 text-center"
    >
      <div class="mb-5 h-16 w-16 flex items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500">
        <el-icon :size="30">
          <Refresh />
        </el-icon>
      </div>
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
      class="flex flex-col items-center border border-base rounded-2xl from-card to-page bg-gradient-to-b px-6 py-16 text-center"
    >
      <div class="mb-5 h-20 w-20 flex items-center justify-center rounded-2xl bg-primary/10 text-primary shadow-inner">
        <el-icon :size="34">
          <Headset />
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

      <div v-else-if="list.length" class="flex items-center gap-4 text-xs text-muted tracking-[0.2em] uppercase">
        <span class="h-px w-14 from-transparent to-strong bg-gradient-to-r" />
        <span>已到底部</span>
        <span class="h-px w-14 from-transparent to-strong bg-gradient-to-l" />
      </div>
    </div>

    <AsmrImportDialog v-model:visible="showImport" @imported="onImported" />
  </div>
</template>

<style scoped>
.asmr-gradient {
  background-image: linear-gradient(135deg, rgba(var(--c-primary), 1), rgba(var(--c-primary-hover), 1));
}

:deep(.el-button--primary:not(.is-link):not(.is-text):not(.is-plain)) {
  border: none !important;
  color: rgb(var(--c-text-on-primary)) !important;
  background-image: linear-gradient(135deg, rgba(var(--c-primary), 1), rgba(var(--c-primary-hover), 1)) !important;
  box-shadow: 0 10px 24px -12px rgba(var(--c-primary), 0.65);
  transition:
    transform 0.2s ease,
    box-shadow 0.2s ease;
}

:deep(.el-button--primary:not(.is-link):not(.is-text):not(.is-plain):hover) {
  transform: translateY(-1px);
  box-shadow: 0 14px 28px -12px rgba(var(--c-primary), 0.75);
}

:deep(.el-input__wrapper),
:deep(.el-select__wrapper) {
  border-radius: 0.75rem;
}
</style>
