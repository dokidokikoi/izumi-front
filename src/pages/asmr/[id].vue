<script setup lang="ts">
import type { AsmrWork } from '~/types'
import { ArrowLeft, PictureFilled, Refresh } from '@element-plus/icons-vue'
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
    <el-button link :icon="ArrowLeft" class="mb-4" @click="router.push('/asmr')">
      返回 ASMR 库
    </el-button>

    <!-- 加载中 -->
    <div v-if="loading" class="grid gap-6 md:grid-cols-[280px_minmax(0,1fr)]">
      <div class="space-y-4">
        <div class="aspect-[4/3] w-full animate-pulse rounded-2xl bg-gray-200 dark:bg-gray-800" />
        <div class="h-28 animate-pulse rounded-2xl bg-gray-200 dark:bg-gray-800" />
      </div>
      <div class="space-y-4">
        <div class="h-6 w-2/3 animate-pulse rounded bg-gray-200 dark:bg-gray-800" />
        <div class="h-4 w-1/2 animate-pulse rounded bg-gray-200 dark:bg-gray-800" />
        <div class="h-40 animate-pulse rounded-2xl bg-gray-200 dark:bg-gray-800" />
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
        <el-button :icon="ArrowLeft" @click="router.push('/asmr')">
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
        <div class="overflow-hidden border border-base rounded-2xl bg-card shadow-sm">
          <el-image
            v-if="coverUrl"
            :src="coverUrl"
            :preview-src-list="[coverUrl]"
            preview-teleported
            fit="cover"
            class="aspect-[4/3] w-full"
          >
            <template #error>
              <div class="aspect-[4/3] flex items-center justify-center bg-input text-faint">
                <el-icon :size="34">
                  <PictureFilled />
                </el-icon>
              </div>
            </template>
          </el-image>
          <div v-else class="aspect-[4/3] flex items-center justify-center bg-input text-faint">
            <el-icon :size="34">
              <PictureFilled />
            </el-icon>
          </div>
        </div>

        <div class="border border-base rounded-2xl bg-card p-4 space-y-3">
          <div v-if="rating > 0" class="flex flex-wrap items-center gap-2">
            <el-rate
              :model-value="rating"
              disabled
              show-score
              score-template="{value}"
            />
            <span class="text-xs text-muted">{{ asmr.rate_cnt }} 条评价</span>
          </div>

          <div class="grid grid-cols-2 gap-3 text-sm">
            <div>
              <div class="text-[11px] text-faint">
                价格
              </div>
              <div class="text-main">
                {{ price || '-' }}
              </div>
            </div>
            <div>
              <div class="text-[11px] text-faint">
                时长
              </div>
              <div class="text-main">
                {{ duration || '-' }}
              </div>
            </div>
            <div>
              <div class="text-[11px] text-faint">
                作品 ID
              </div>
              <div class="text-main">
                #{{ asmr.id }}
              </div>
            </div>
            <div v-if="adult">
              <div class="text-[11px] text-faint">
                分级
              </div>
              <div class="text-rose-500 font-semibold">
                18+
              </div>
            </div>
            <div v-if="importedCount">
              <div class="text-[11px] text-faint">
                已入库
              </div>
              <div class="text-main">
                {{ importedCount }} 个版本
              </div>
            </div>
          </div>
        </div>
      </aside>

      <!-- 右栏 -->
      <section class="min-w-0 space-y-5">
        <div>
          <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span v-if="circle" class="rounded-full bg-input px-2.5 py-0.5">
              {{ circle }}
            </span>
            <span v-if="adult" class="rounded-full bg-rose-500/10 px-2.5 py-0.5 text-rose-500 font-semibold">
              18+
            </span>
            <span v-if="importedCount" class="rounded-full bg-success/10 px-2.5 py-0.5 text-success">
              已入库 {{ importedCount }} 个版本
            </span>
            <span v-if="selectedWork" class="rounded-full bg-input px-2.5 py-0.5">
              {{ languageLabel(selectedWork.Language) }}
            </span>
          </div>

          <h1 class="mt-2 text-2xl text-main font-extrabold leading-snug">
            {{ title }}
          </h1>

          <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
            <span v-if="selectedWork?.rel_ids?.length">
              RJ {{ selectedWork.rel_ids.join(' / ') }}
            </span>
            <span v-if="releaseDate">发售 {{ releaseDate }}</span>
            <span v-if="sales">销量 {{ sales }}</span>
          </div>
        </div>

        <!-- 标签 -->
        <div v-if="tags.length" class="flex flex-wrap gap-1.5">
          <button
            v-for="tag in tags"
            :key="tag.id"
            type="button"
            class="rounded-full bg-input px-2.5 py-1 text-xs text-main transition hover:text-primary"
            @click="goTag(tag.id)"
          >
            {{ tag.name }}
          </button>
        </div>

        <!-- 参与人员 -->
        <div class="border border-base rounded-2xl bg-card p-4">
          <h2 class="mb-3 text-xs text-muted font-bold tracking-wider uppercase">
            参与人员
          </h2>
          <AsmrStaffGroups :staff="asmr.staff" @select="goStaff" />
        </div>

        <!-- 语言版本 / 文件 -->
        <div v-if="works.length" class="border border-base rounded-2xl bg-card p-4">
          <div class="mb-3 flex items-center justify-between">
            <h2 class="text-xs text-muted font-bold tracking-wider uppercase">
              语言版本 / 文件
            </h2>
            <span class="text-xs text-faint">{{ works.length }} 个版本</span>
          </div>
          <AsmrWorkPanel
            v-model:selected-index="selectedIndex"
            :works="works"
            :reimporting-id="reimportingId"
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
