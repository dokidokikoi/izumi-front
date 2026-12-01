<script setup lang="ts">
import type { PathInfo } from '~/types'
import {
  ArrowLeft,
  ArrowRight,
  Folder,
  FolderChecked,
  FolderOpened,
  Loading,
  PriceTag,
  Refresh,
  Warning,
} from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { asmrApi, getAsmrLibraryRoots } from '~/apis/asmr'
import { useAsmrBrowser } from '~/composables/useAsmrBrowser'
import { extractWorkIdFromPath, looksLikeWorkId } from '~/utils/asmr'

const emit = defineEmits<{
  (e: 'imported', path: string): void
}>()
const visible = defineModel<boolean>('visible', { required: true })
const router = useRouter()

const {
  root,
  currentPath,
  selectedPath,
  dirs,
  breadcrumbs,
  isAtRoot,
  loading: browserLoading,
  warming,
  error: browserError,
  setRoots,
  clear: clearBrowser,
  openRoot,
  enter: enterDir,
  up: goUp,
  refresh: refreshDir,
  select: selectDir,
} = useAsmrBrowser()

const mode = ref<'browse' | 'manual'>('browse')
const roots = ref<string[]>([])
const rootsLoading = ref(false)
const manualPath = ref('')
const submitting = ref(false)
const submitError = ref('')
const elapsed = ref(0)

const targetPath = computed(() => {
  if (mode.value === 'manual')
    return manualPath.value.trim()
  return selectedPath.value || currentPath.value
})

const idHint = computed(() => extractWorkIdFromPath(targetPath.value))
const namingWarning = computed(() => (
  targetPath.value && !looksLikeWorkId(idHint.value)
    ? '目录名中未检测到 RJ 编号，后端可能无法识别该作品'
    : ''
))
const multiTokenWarning = computed(() => {
  const segment = targetPath.value.replace(/\/+$/, '').split('/').pop() ?? ''
  const tokens = segment.trim().split(' ').filter(Boolean)
  if (tokens.length < 2)
    return ''
  return `目录名包含多个片段，后端将使用第二个片段「${tokens[1]}」作为作品编号`
})
const canSubmit = computed(() => (
  !submitting.value
  && !!targetPath.value
  && targetPath.value.startsWith('/')
))

function basename(path: string) {
  return path.replace(/\/+$/, '').split('/').pop() || path
}

function onRootChange(value: string | number | boolean | undefined) {
  const path = String(value ?? '')
  if (!path)
    return
  manualPath.value = path
  openRoot(path)
}

function goTo(path: string) {
  enterDir(path)
}

function pickDir(entry: PathInfo) {
  selectDir(entry)
}

function enterPicked(path: string) {
  enterDir(path)
  manualPath.value = path
}

function switchMode(next: string | number | boolean | undefined) {
  if (submitting.value)
    return
  const value = next === 'manual' ? 'manual' : 'browse'
  mode.value = value
  if (value === 'manual')
    manualPath.value = selectedPath.value || currentPath.value || root.value
}

async function initialize() {
  mode.value = 'browse'
  manualPath.value = ''
  submitError.value = ''
  elapsed.value = 0
  submitting.value = false
  clearBrowser()
  rootsLoading.value = true
  try {
    const list = await getAsmrLibraryRoots()
    roots.value = list
    setRoots(list)
    if (list.length) {
      manualPath.value = list[0]
      await openRoot(list[0])
    }
  }
  finally {
    rootsLoading.value = false
  }
}

function beforeClose(done: () => void) {
  if (submitting.value) {
    ElMessage.warning('导入进行中，请等待完成')
    return
  }
  done()
}

async function submit() {
  if (!canSubmit.value)
    return

  const path = targetPath.value
  if (!looksLikeWorkId(idHint.value)) {
    try {
      await ElMessageBox.confirm(
        `目录名中未检测到 RJ 编号，后端会按目录名解析作品编号，可能导致导入失败。\n将导入：${path}`,
        '确认导入',
        { confirmButtonText: '仍然导入', cancelButtonText: '取消', type: 'warning' },
      )
    }
    catch {
      return
    }
  }

  submitting.value = true
  submitError.value = ''
  elapsed.value = 0
  const timer = setInterval(() => {
    elapsed.value++
  }, 1000)

  try {
    await asmrApi.load(path)
    ElMessage.success('ASMR 导入成功')
    emit('imported', path)
    visible.value = false
  }
  catch (err: any) {
    if (err?.isAxiosError) {
      submitError.value = err.code === 'ECONNABORTED'
        ? '请求超时，后台可能仍在处理，请稍后刷新列表确认'
        : `网络错误：${err.message}`
    }
    else {
      submitError.value = `${err?.message || '导入失败'}（请检查目录名与路径，或查看后端日志）`
    }
  }
  finally {
    clearInterval(timer)
    submitting.value = false
  }
}

watch(visible, (open) => {
  if (open)
    initialize()
})
</script>

<template>
  <el-dialog
    v-model="visible"
    width="min(680px, calc(100vw - 24px))"
    :close-on-click-modal="!submitting"
    :close-on-press-escape="!submitting"
    :show-close="!submitting"
    :before-close="beforeClose"
  >
    <template #header>
      <div class="flex items-center gap-3 pr-6">
        <div class="asmr-import-gradient h-10 w-10 flex shrink-0 items-center justify-center rounded-xl text-text shadow-lg shadow-primary/20">
          <el-icon :size="20">
            <FolderOpened />
          </el-icon>
        </div>
        <div class="min-w-0">
          <div class="text-base text-main font-bold">
            导入单个 ASMR
          </div>
          <div class="mt-0.5 text-xs text-muted">
            从本地目录抓取作品信息、音轨与字幕
          </div>
        </div>
      </div>
    </template>

    <div class="space-y-4">
      <!-- 模式切换 -->
      <div class="inline-flex border border-base rounded-xl bg-page/60 p-1">
        <button
          type="button"
          class="rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all disabled:cursor-not-allowed disabled:opacity-50"
          :class="mode === 'browse' ? 'bg-card text-primary shadow-sm' : 'text-muted hover:text-main'"
          :disabled="submitting"
          @click="switchMode('browse')"
        >
          浏览目录
        </button>
        <button
          type="button"
          class="rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all disabled:cursor-not-allowed disabled:opacity-50"
          :class="mode === 'manual' ? 'bg-card text-primary shadow-sm' : 'text-muted hover:text-main'"
          :disabled="submitting"
          @click="switchMode('manual')"
        >
          手动输入
        </button>
      </div>

      <!-- 浏览模式 -->
      <template v-if="mode === 'browse'">
        <div v-if="rootsLoading" class="flex items-center justify-center gap-2 border border-base rounded-xl bg-page/50 py-8 text-sm text-muted">
          <Loading class="h-4 w-4 animate-spin" />
          正在读取系统策略...
        </div>

        <div v-else-if="!roots.length" class="flex items-start gap-2 border border-amber-500/20 rounded-xl bg-amber-500/5 px-3 py-3 text-xs text-amber-600 dark:text-amber-400">
          <el-icon :size="15" class="mt-0.5 shrink-0">
            <Warning />
          </el-icon>
          <div>
            <div class="font-semibold">
              未配置 ASMR 库路径
            </div>
            <div class="mt-0.5">
              请先在系统设置中添加 asmr_library 路径，或切换到「手动输入」。
            </div>
          </div>
        </div>

        <template v-else>
          <div class="flex items-center gap-2">
            <span class="shrink-0 text-xs text-muted">根目录</span>
            <el-select
              :model-value="root"
              class="flex-1"
              :disabled="submitting"
              @change="onRootChange"
            >
              <template #prefix>
                <el-icon><FolderOpened /></el-icon>
              </template>
              <el-option v-for="item in roots" :key="item" :label="item" :value="item" />
            </el-select>
            <el-button :icon="Refresh" circle :loading="browserLoading" :disabled="submitting" @click="refreshDir" />
          </div>

          <!-- 面包屑 -->
          <div class="flex flex-wrap items-center gap-1">
            <button
              v-if="!isAtRoot"
              type="button"
              class="inline-flex items-center gap-1 rounded-md bg-input px-2 py-1 text-[11px] text-muted transition hover:text-primary"
              :disabled="submitting"
              @click="goUp"
            >
              <el-icon :size="11">
                <ArrowLeft />
              </el-icon>
              上级
            </button>
            <template v-for="(crumb, index) in breadcrumbs" :key="crumb.path">
              <span v-if="index > 0" class="text-[10px] text-faint">/</span>
              <button
                type="button"
                class="rounded-md px-1.5 py-0.5 text-[11px] transition"
                :class="index === breadcrumbs.length - 1 ? 'bg-primary/8 text-primary font-medium' : 'text-muted hover:bg-input hover:text-main'"
                :disabled="submitting"
                @click="goTo(crumb.path)"
              >
                {{ crumb.label }}
              </button>
            </template>
          </div>

          <!-- 目录列表 -->
          <div class="max-h-64 min-h-56 overflow-auto border border-base rounded-xl bg-page/40 p-1.5">
            <div v-if="browserLoading || warming" class="h-52 flex flex-col items-center justify-center gap-2 text-sm text-muted">
              <Loading class="h-5 w-5 animate-spin" />
              <span>{{ warming ? '目录缓存预热中，请稍候…' : '正在读取目录…' }}</span>
            </div>

            <div v-else-if="browserError" class="h-52 flex flex-col items-center justify-center gap-2 text-sm">
              <span class="text-amber-500">{{ browserError }}</span>
              <el-button link size="small" :icon="Refresh" @click="refreshDir">
                重试
              </el-button>
            </div>

            <div v-else-if="!dirs.length" class="h-52 flex flex-col items-center justify-center gap-2 text-sm text-muted">
              <div class="h-10 w-10 flex items-center justify-center rounded-xl bg-input">
                <el-icon :size="18">
                  <Folder />
                </el-icon>
              </div>
              当前目录没有子文件夹
            </div>

            <template v-else>
              <div
                v-for="entry in dirs"
                :key="entry.path"
                class="group flex cursor-pointer items-center gap-2 border border-transparent rounded-xl px-2 py-2 transition-all"
                :class="selectedPath === entry.path
                  ? 'border-primary/40 bg-primary/10'
                  : 'hover:border-base hover:bg-card'"
                @click="pickDir(entry)"
                @dblclick="enterPicked(entry.path)"
              >
                <span
                  class="h-8 w-8 flex shrink-0 items-center justify-center rounded-lg transition"
                  :class="selectedPath === entry.path ? 'bg-primary text-text shadow-md shadow-primary/20' : 'bg-amber-500/10 text-amber-500'"
                >
                  <el-icon :size="15">
                    <Folder />
                  </el-icon>
                </span>
                <span
                  class="min-w-0 flex-1 truncate text-sm"
                  :class="selectedPath === entry.path ? 'text-primary font-medium' : 'text-main'"
                  :title="entry.path"
                >
                  {{ basename(entry.path) }}
                </span>
                <span v-if="selectedPath === entry.path" class="shrink-0 rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary font-medium">
                  已选
                </span>
                <button
                  type="button"
                  class="shrink-0 rounded-lg bg-card px-2 py-1 text-[11px] text-muted opacity-100 transition hover:text-primary sm:opacity-0 sm:group-hover:opacity-100"
                  @click.stop="enterPicked(entry.path)"
                >
                  <el-icon :size="11">
                    <ArrowRight />
                  </el-icon>
                  进入
                </button>
              </div>
            </template>
          </div>

          <p class="text-xs text-muted">
            单击选中文件夹，双击进入；不选中时导入当前目录。
          </p>
        </template>
      </template>

      <!-- 手动输入 -->
      <template v-else>
        <el-input
          v-model="manualPath"
          placeholder="服务器绝对路径，例如 /home/user/asmr/RJ01683351"
          :disabled="submitting"
          clearable
        >
          <template #prefix>
            <el-icon><FolderOpened /></el-icon>
          </template>
        </el-input>
        <p class="text-xs text-muted">
          文件夹名应为 RJ 编号，或形如「RJ01759709 RJ01759710」的多版本目录。
        </p>
      </template>

      <!-- 目标信息 -->
      <div class="border border-base rounded-xl from-primary/5 via-page to-page bg-gradient-to-br p-3 space-y-2">
        <div class="flex items-center gap-2">
          <div class="h-6 w-6 flex items-center justify-center rounded-lg bg-primary/10 text-primary">
            <el-icon :size="13">
              <PriceTag />
            </el-icon>
          </div>
          <span class="text-xs text-main font-semibold">导入目标</span>
          <span v-if="canSubmit" class="ml-auto rounded-full bg-success/10 px-2 py-0.5 text-[10px] text-success font-medium">
            路径有效
          </span>
        </div>
        <div
          class="break-all rounded-lg bg-card px-2.5 py-2 text-[11px] font-mono"
          :class="targetPath ? 'text-main' : 'text-faint'"
        >
          {{ targetPath || '未选择' }}
        </div>
        <div v-if="idHint" class="flex flex-wrap items-center gap-2 text-[11px]">
          <span class="text-muted">解析出的作品编号</span>
          <span class="rounded-md bg-primary/10 px-2 py-0.5 text-primary font-mono">{{ idHint }}</span>
        </div>
        <div v-if="namingWarning" class="flex items-start gap-1.5 rounded-lg bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-600 dark:text-amber-400">
          <el-icon :size="13" class="mt-0.5 shrink-0">
            <Warning />
          </el-icon>
          {{ namingWarning }}
        </div>
        <div v-if="multiTokenWarning" class="flex items-start gap-1.5 rounded-lg bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-600 dark:text-amber-400">
          <el-icon :size="13" class="mt-0.5 shrink-0">
            <Warning />
          </el-icon>
          {{ multiTokenWarning }}
        </div>
      </div>

      <div v-if="submitError" class="flex items-start gap-2 border border-error/20 rounded-xl bg-error/5 px-3 py-2.5 text-xs text-error">
        <el-icon :size="14" class="mt-0.5 shrink-0">
          <Warning />
        </el-icon>
        {{ submitError }}
      </div>

      <div v-if="submitting" class="flex items-center gap-3 border border-primary/20 rounded-xl bg-primary/5 px-3 py-2.5">
        <Loading class="h-4 w-4 shrink-0 animate-spin text-primary" />
        <div class="min-w-0 text-xs text-main">
          正在抓取 DLsite / asmr.one 数据并写入数据库，可能需要数十秒
          <span class="text-muted">（已等待 {{ elapsed }}s）</span>
        </div>
      </div>
    </div>

    <template #footer>
      <el-button :disabled="submitting" @click="visible = false">
        取消
      </el-button>
      <el-button
        v-if="!roots.length && mode === 'browse'"
        type="primary"
        @click="router.push('/policy'); visible = false"
      >
        前往设置
      </el-button>
      <el-button type="primary" :icon="FolderChecked" :loading="submitting" :disabled="!canSubmit" @click="submit">
        导入
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.asmr-import-gradient {
  background-image: linear-gradient(135deg, rgba(var(--c-primary), 1), rgba(var(--c-primary-hover), 1));
}

:deep(.el-button--primary:not(.is-link):not(.is-text):not(.is-plain)) {
  border: none !important;
  color: rgb(var(--c-text-on-primary)) !important;
  background-image: linear-gradient(135deg, rgba(var(--c-primary), 1), rgba(var(--c-primary-hover), 1)) !important;
  box-shadow: 0 10px 24px -12px rgba(var(--c-primary), 0.65);
}

:deep(.el-input__wrapper),
:deep(.el-select__wrapper) {
  border-radius: 0.75rem;
}
</style>
