<script setup lang="ts">
import type { AsmrWork } from '~/types'
import {
  ArrowLeft,
  FolderChecked,
  Headset,
  InfoFilled,
  Money,
  PictureFilled,
  PriceTag,
  Refresh,
  Timer,
  User,
  Warning,
} from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { asmrApi } from '~/apis/asmr'
import { useAsmrDetail } from '~/composables/useAsmrDetail'
import {
  asmrTitle,
  formatDate,
  formatDuration,
  formatPrice,
  formatSaleCount,
  isAdult,
  languageLabel,
  sumSales,
} from '~/utils/asmr'
import { imageUrl } from '~/utils/image'

const route = useRoute()
const router = useRouter()

const asmrId = computed(() => Number((route.params as { id: number }).id))
const {
  asmr,
  loading,
  error,
  works,
  selectedIndex,
  selectedWork,
  importedCount,
  load,
} = useAsmrDetail(asmrId)

const reimportingId = ref<number | null>(null)

const title = computed(() => asmrTitle(asmr.value, selectedWork.value))
const circle = computed(() => asmr.value?.brand?.name?.trim() || '')
const price = computed(() => formatPrice(asmr.value?.price, asmr.value?.currency))
const duration = computed(() => formatDuration(asmr.value?.duration))
const rating = computed(() => asmr.value?.rate ?? 0)
const adult = computed(() => isAdult(asmr.value?.age_category))
const sales = computed(() => formatSaleCount(sumSales(asmr.value?.works)))
const tags = computed(() => (asmr.value?.tags ?? []).filter(tag => tag.name))
const releaseDate = computed(() => formatDate(selectedWork.value?.release_date))
const coverUrl = computed(() => imageUrl(asmr.value?.cover))

function scrollToTop() {
  document.querySelector('.mainRef')?.scrollTo({ top: 0, behavior: 'smooth' })
}

function goBack() {
  const back = typeof window !== 'undefined' ? window.history.state?.back : null
  const backPath = typeof back === 'string' ? back.split(/[?#]/)[0] : null
  if (backPath === '/asmr' || backPath === '/asmr/')
    router.back()
  else
    router.push('/asmr')
}

function goTag(id: number) {
  router.push({ path: '/asmr', query: { tags: String(id) } })
}

function goStaff(name: string) {
  router.push({ path: '/asmr', query: { staff: name } })
}

async function reimport(work: AsmrWork) {
  if (!work.path || reimportingId.value)
    return

  try {
    await ElMessageBox.confirm(
      `将重新抓取该版本数据并刷新，可能需要数十秒：\n${work.path}`,
      '重新导入',
      { confirmButtonText: '重新导入', cancelButtonText: '取消', type: 'warning' },
    )
  }
  catch {
    return
  }

  reimportingId.value = work.id
  try {
    await asmrApi.load(work.path)
    ElMessage.success('重新导入完成')
    await load({ path: work.path, relIds: work.rel_ids })
  }
  catch (err: any) {
    if (err?.isAxiosError && err.code === 'ECONNABORTED')
      ElMessage.warning('请求超时，后台可能仍在处理，请稍后刷新')
  }
  finally {
    reimportingId.value = null
  }
}

watch(asmrId, () => scrollToTop())
</script>

<template>
  <div class="mx-auto max-w-6xl px-4 py-6 text-left sm:px-6">
    <el-button link :icon="ArrowLeft" class="mb-4" @click="goBack">
      返回 ASMR 库
    </el-button>

    <!-- 加载中 -->
    <div v-if="loading" class="grid gap-6 md:grid-cols-[280px_minmax(0,1fr)]">
      <div class="space-y-4">
        <div class="aspect-[4/3] w-full animate-pulse rounded-2xl bg-input" />
        <div class="h-28 animate-pulse rounded-2xl bg-input" />
      </div>
      <div class="space-y-4">
        <div class="h-6 w-2/3 animate-pulse rounded bg-input" />
        <div class="h-4 w-1/2 animate-pulse rounded bg-input" />
        <div class="h-40 animate-pulse rounded-2xl bg-input" />
      </div>
    </div>

    <!-- 错误 / 不存在 -->
    <el-result
      v-else-if="error || !asmr"
      icon="error"
      :title="error || '作品不存在'"
      sub-title="请检查作品 ID，或返回 ASMR 库"
    >
      <template #extra>
        <el-button :icon="ArrowLeft" @click="goBack">
          返回 ASMR 库
        </el-button>
        <el-button type="primary" :icon="Refresh" @click="load()">
          重试
        </el-button>
      </template>
    </el-result>

    <!-- 详情 -->
    <div v-else class="grid gap-6 md:grid-cols-[280px_minmax(0,1fr)]">
      <!-- 左栏 -->
      <aside class="self-start md:sticky md:top-4 space-y-4">
        <div class="group relative overflow-hidden border border-base rounded-2xl bg-card p-1.5 shadow-sm">
          <el-image
            v-if="coverUrl"
            :src="coverUrl"
            :preview-src-list="[coverUrl]"
            preview-teleported
            fit="cover"
            class="aspect-[4/3] w-full rounded-xl"
          >
            <template #error>
              <div class="aspect-[4/3] flex items-center justify-center rounded-xl bg-input text-faint">
                <el-icon :size="34">
                  <PictureFilled />
                </el-icon>
              </div>
            </template>
          </el-image>
          <div v-else class="aspect-[4/3] flex items-center justify-center rounded-xl bg-input text-faint">
            <el-icon :size="34">
              <PictureFilled />
            </el-icon>
          </div>
          <div class="pointer-events-none absolute inset-x-1.5 bottom-1.5 flex items-end justify-between from-black/70 via-black/20 to-transparent bg-gradient-to-t px-3 pb-2 pt-10">
            <span class="rounded-md bg-white/15 px-2 py-0.5 text-[11px] text-white font-semibold backdrop-blur-sm">
              {{ price || '-' }}
            </span>
            <span v-if="adult" class="rounded-md from-rose-500 to-red-600 bg-gradient-to-r px-2 py-0.5 text-[10px] text-white font-bold shadow-lg shadow-rose-500/20">
              18+
            </span>
          </div>
        </div>

        <div class="border border-base rounded-2xl bg-card p-4 shadow-sm">
          <div class="mb-3 flex items-center gap-2">
            <div class="h-6 w-6 flex items-center justify-center rounded-lg bg-primary/10 text-primary">
              <el-icon :size="13">
                <InfoFilled />
              </el-icon>
            </div>
            <span class="text-xs text-main font-semibold">作品信息</span>
            <span v-if="adult" class="ml-auto rounded-md bg-rose-500/10 px-2 py-0.5 text-[10px] text-rose-500 font-semibold">18+</span>
          </div>

          <div v-if="rating > 0" class="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-page/60 px-2.5 py-2">
            <el-rate
              :model-value="rating"
              disabled
              show-score
              score-template="{value}"
            />
            <span class="text-xs text-muted">{{ asmr.rate_cnt }} 条评价</span>
          </div>

          <div class="grid grid-cols-2 gap-2 text-sm">
            <div class="flex items-center gap-2 rounded-xl bg-page/60 p-2.5">
              <span class="h-7 w-7 flex items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500">
                <el-icon :size="14"><Money /></el-icon>
              </span>
              <span class="min-w-0">
                <span class="block text-[10px] text-muted">价格</span>
                <span class="block truncate text-main font-medium">{{ price || '-' }}</span>
              </span>
            </div>
            <div class="flex items-center gap-2 rounded-xl bg-page/60 p-2.5">
              <span class="h-7 w-7 flex items-center justify-center rounded-lg bg-sky-500/10 text-sky-500">
                <el-icon :size="14"><Timer /></el-icon>
              </span>
              <span class="min-w-0">
                <span class="block text-[10px] text-muted">时长</span>
                <span class="block truncate text-main font-medium">{{ duration || '-' }}</span>
              </span>
            </div>
            <div class="flex items-center gap-2 rounded-xl bg-page/60 p-2.5">
              <span class="h-7 w-7 flex items-center justify-center rounded-lg bg-violet-500/10 text-violet-500">
                <el-icon :size="14"><PriceTag /></el-icon>
              </span>
              <span class="min-w-0">
                <span class="block text-[10px] text-muted">作品 ID</span>
                <span class="block truncate text-main font-medium">#{{ asmr.id }}</span>
              </span>
            </div>
            <div v-if="adult" class="flex items-center gap-2 rounded-xl bg-page/60 p-2.5">
              <span class="h-7 w-7 flex items-center justify-center rounded-lg bg-rose-500/10 text-rose-500">
                <el-icon :size="14"><Warning /></el-icon>
              </span>
              <span class="min-w-0">
                <span class="block text-[10px] text-muted">分级</span>
                <span class="block truncate text-rose-500 font-medium">18+</span>
              </span>
            </div>
            <div v-if="importedCount" class="col-span-2 flex items-center gap-2 rounded-xl bg-page/60 p-2.5">
              <span class="h-7 w-7 flex items-center justify-center rounded-lg bg-primary/10 text-primary">
                <el-icon :size="14"><FolderChecked /></el-icon>
              </span>
              <span class="min-w-0">
                <span class="block text-[10px] text-muted">已入库版本</span>
                <span class="block truncate text-main font-medium">{{ importedCount }} 个</span>
              </span>
            </div>
          </div>
        </div>
      </aside>

      <!-- 右栏 -->
      <section class="min-w-0 space-y-5">
        <div>
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <span v-if="circle" class="inline-flex items-center gap-1 border border-base rounded-full bg-card px-2.5 py-0.5 text-muted">
              <span class="h-1.5 w-1.5 rounded-full bg-primary" />
              {{ circle }}
            </span>
            <span v-if="adult" class="rounded-full bg-rose-500/10 px-2.5 py-0.5 text-rose-500 font-semibold">
              18+
            </span>
            <span v-if="importedCount" class="rounded-full bg-success/10 px-2.5 py-0.5 text-success font-medium">
              已入库 {{ importedCount }} 个版本
            </span>
            <span v-if="selectedWork" class="rounded-full bg-primary/8 px-2.5 py-0.5 text-primary font-medium">
              {{ languageLabel(selectedWork.Language) }}
            </span>
          </div>

          <h1 class="mt-3 text-2xl text-main font-extrabold leading-snug tracking-tight">
            {{ title }}
          </h1>

          <div class="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span v-if="selectedWork?.rel_ids?.length" class="rounded-md bg-page/60 px-2 py-0.5 text-muted">
              RJ {{ selectedWork.rel_ids.join(' / ') }}
            </span>
            <span v-if="releaseDate" class="rounded-md bg-page/60 px-2 py-0.5 text-muted">发售 {{ releaseDate }}</span>
            <span v-if="sales" class="rounded-md bg-page/60 px-2 py-0.5 text-muted">销量 {{ sales }}</span>
          </div>
        </div>

        <!-- 标签 -->
        <div v-if="tags.length" class="flex flex-wrap gap-1.5">
          <button
            v-for="tag in tags"
            :key="tag.id"
            type="button"
            class="border border-base rounded-lg bg-page/60 px-2.5 py-1 text-xs text-main transition-all hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
            @click="goTag(tag.id)"
          >
            {{ tag.name }}
          </button>
        </div>

        <!-- 参与人员 -->
        <div class="border border-base rounded-2xl bg-card p-4 shadow-sm">
          <div class="mb-3 flex items-center gap-2">
            <div class="h-6 w-6 flex items-center justify-center rounded-lg bg-primary/10 text-primary">
              <el-icon :size="13">
                <User />
              </el-icon>
            </div>
            <h2 class="text-xs text-main font-semibold">
              参与人员
            </h2>
            <span class="ml-auto text-[10px] text-muted">{{ asmr.staff?.length ?? 0 }}</span>
          </div>
          <AsmrStaffGroups :staff="asmr.staff" @select="goStaff" />
        </div>

        <!-- 语言版本 / 文件 -->
        <div v-if="works.length" class="border border-base rounded-2xl bg-card p-4 shadow-sm">
          <div class="mb-3 flex items-center gap-2">
            <div class="h-6 w-6 flex items-center justify-center rounded-lg bg-primary/10 text-primary">
              <el-icon :size="13">
                <Headset />
              </el-icon>
            </div>
            <h2 class="text-xs text-main font-semibold">
              语言版本 / 文件
            </h2>
            <span class="ml-auto rounded-full bg-input px-2 py-0.5 text-[10px] text-muted font-medium">{{ works.length }} 个版本</span>
          </div>
          <AsmrWorkPanel
            v-model:selected-index="selectedIndex"
            :asmr-id="asmr.id"
            :works="works"
            :reimporting-id="reimportingId"
            :cover="asmr.cover"
            @reimport="reimport"
          />
        </div>

        <div v-else class="border border-base rounded-2xl bg-card p-6 text-sm text-muted">
          该作品暂无可展示的版本信息。
        </div>
      </section>
    </div>
  </div>
</template>
