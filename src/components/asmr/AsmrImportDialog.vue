<script setup lang="ts">
import type { PathInfo } from '~/types'
import { ArrowLeft, ArrowRight, Folder, Loading, Refresh } from '@element-plus/icons-vue'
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
    title="导入单个 ASMR"
    width="min(680px, calc(100vw - 24px))"
    :close-on-click-modal="!submitting"
    :close-on-press-escape="!submitting"
    :show-close="!submitting"
    :before-close="beforeClose"
  >
    <div class="space-y-4">
      <el-radio-group :model-value="mode" :disabled="submitting" @change="switchMode">
        <el-radio-button value="browse">
          浏览目录
        </el-radio-button>
        <el-radio-button value="manual">
          手动输入
        </el-radio-button>
      </el-radio-group>

      <!-- 浏览模式 -->
      <template v-if="mode === 'browse'">
        <div v-if="rootsLoading" class="flex items-center justify-center gap-2 py-6 text-sm text-muted">
          <Loading class="h-4 w-4 animate-spin" />
          正在读取系统策略...
        </div>

        <el-alert
          v-else-if="!roots.length"
          title="未配置 ASMR 库路径"
          type="warning"
          :closable="false"
        >
          <template #default>
            请先在系统设置中添加 asmr_library 路径，或切换到「手动输入」。
          </template>
        </el-alert>

        <template v-else>
          <div class="flex items-center gap-2">
            <span class="shrink-0 text-xs text-muted">根目录</span>
            <el-select
              :model-value="root"
              class="flex-1"
              :disabled="submitting"
              @change="onRootChange"
            >
              <el-option v-for="item in roots" :key="item" :label="item" :value="item" />
            </el-select>
            <el-button :icon="Refresh" circle :loading="browserLoading" :disabled="submitting" @click="refreshDir" />
          </div>

          <!-- 面包屑 -->
          <div class="flex flex-wrap items-center gap-1">
            <el-button v-if="!isAtRoot" link size="small" :icon="ArrowLeft" :disabled="submitting" @click="goUp">
              上级
            </el-button>
            <template v-for="(crumb, index) in breadcrumbs" :key="crumb.path">
              <span v-if="index > 0" class="text-xs text-faint">/</span>
              <el-button link size="small" :disabled="submitting" @click="goTo(crumb.path)">
                {{ crumb.label }}
              </el-button>
            </template>
          </div>

          <!-- 目录列表 -->
          <div class="h-64 overflow-auto border border-base rounded-lg bg-page p-2">
            <div v-if="browserLoading || warming" class="h-full flex flex-col items-center justify-center gap-2 text-sm text-muted">
              <Loading class="h-5 w-5 animate-spin" />
              <span>{{ warming ? '目录缓存预热中，请稍候…' : '正在读取目录…' }}</span>
            </div>

            <div v-else-if="browserError" class="h-full flex flex-col items-center justify-center gap-2 text-sm">
              <span class="text-amber-500">{{ browserError }}</span>
              <el-button link size="small" :icon="Refresh" @click="refreshDir">
                重试
              </el-button>
            </div>

            <div v-else-if="!dirs.length" class="h-full flex items-center justify-center text-sm text-muted">
              当前目录没有子文件夹
            </div>

            <template v-else>
              <div
                v-for="entry in dirs"
                :key="entry.path"
                class="group flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 transition"
                :class="selectedPath === entry.path ? 'bg-primary/10 text-primary' : 'text-main hover:bg-hover'"
                @click="pickDir(entry)"
                @dblclick="enterPicked(entry.path)"
              >
                <el-icon class="shrink-0">
                  <Folder />
                </el-icon>
                <span class="flex-1 truncate text-sm" :title="entry.path">{{ basename(entry.path) }}</span>
                <el-button
                  link
                  size="small"
                  :icon="ArrowRight"
                  class="opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                  @click.stop="enterPicked(entry.path)"
                >
                  进入
                </el-button>
              </div>
            </template>
          </div>

          <p class="text-xs text-faint">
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
        />
        <p class="text-xs text-faint">
          文件夹名应为 RJ 编号，或形如「RJ01759709 RJ01759710」的多版本目录。
        </p>
      </template>

      <!-- 目标信息 -->
      <div class="rounded-lg bg-input p-3 text-xs space-y-1">
        <div class="text-muted">
          将导入：<span class="break-all text-main font-mono">{{ targetPath || '未选择' }}</span>
        </div>
        <div v-if="idHint" class="text-muted">
          解析出的作品编号：<span class="text-main font-mono">{{ idHint }}</span>
        </div>
        <div v-if="namingWarning" class="text-amber-500">
          {{ namingWarning }}
        </div>
        <div v-if="multiTokenWarning" class="text-amber-500">
          {{ multiTokenWarning }}
        </div>
      </div>

      <el-alert v-if="submitError" :title="submitError" type="error" :closable="false" />

      <div v-if="submitting" class="flex items-center gap-2 text-sm text-primary">
        <Loading class="h-4 w-4 animate-spin" />
        正在抓取 DLsite / asmr.one 数据并写入数据库，可能需要数十秒（已等待 {{ elapsed }}s）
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
      <el-button type="primary" :loading="submitting" :disabled="!canSubmit" @click="submit">
        导入
      </el-button>
    </template>
  </el-dialog>
</template>
