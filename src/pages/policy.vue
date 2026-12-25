<script setup lang="ts">
import {
  Connection,
  Delete,
  DocumentAdd,
  Folder,
  Headset,
  Notebook,
  Plus,
  Setting,
  Warning,
} from '@element-plus/icons-vue'
import { useMediaQuery } from '@vueuse/core'
import { ElMessage, ElMessageBox } from 'element-plus'
import { onMounted, reactive, ref } from 'vue'
import { policyApi } from '~/apis/game'

// --- 类型定义 ---
interface ScraperHeader {
  key: string
  value: string
}

interface ScraperConfig {
  proxy: string
  header: ScraperHeader[] // 将 Map 转换为数组方便前端编辑
}

// interface SystemConfig {
//   game_library: string[]
// }

// --- 状态管理 ---
const loading = ref(false)
const saving = ref(false)

// 表单数据
const form = reactive({
  system: {
    game_library: [] as string[],
    asmr_library: [] as string[],
    manga_library: [] as string[],
    book_library: [] as string[],
  },
  scraper: {} as Record<string, ScraperConfig>,
})

// 保留 system 策略的完整原始内容，保存时合并，避免丢失 manga_library 等字段
const rawSystem = ref<Record<string, unknown>>({})
const systemParseError = ref(false)
const isMobile = useMediaQuery('(max-width: 639px)')

// --- 核心逻辑 ---

// 1. 加载设置并转换数据结构 (Map -> Array)
async function loadSettings() {
  loading.value = true
  try {
    const res = await policyApi.get()
    const data = res.data

    // 解析 System
    if (data.system) {
      try {
        const sys = JSON.parse(data.system)
        rawSystem.value = sys && typeof sys === 'object' && !Array.isArray(sys) ? sys : {}
        systemParseError.value = false

        form.system.game_library = Array.isArray(sys.game_library) ? [...sys.game_library] : []
        form.system.asmr_library = Array.isArray(sys.asmr_library) ? [...sys.asmr_library] : []
        form.system.manga_library = Array.isArray(sys.manga_library) ? [...sys.manga_library] : []
        form.system.book_library = Array.isArray(sys.book_library) ? [...sys.book_library] : []
      }
      catch (err) {
        console.error(err)
        systemParseError.value = true
        ElMessage.error('系统策略解析失败，已禁用 SYSTEM 策略保存')
      }

      if (form.system.game_library.length === 0) {
        form.system.game_library.push('')
      }
      if (form.system.asmr_library.length === 0) {
        form.system.asmr_library.push('')
      }
      if (form.system.manga_library.length === 0) {
        form.system.manga_library.push('')
      }
      if (form.system.book_library.length === 0) {
        form.system.book_library.push('')
      }
    }

    // 解析 Scraper
    if (data.scraper) {
      const scrapers = JSON.parse(data.scraper)
      for (const [name, config] of Object.entries(scrapers) as [string, any][]) {
        const headersArray: ScraperHeader[] = []
        if (config.header) {
          for (const [k, v] of Object.entries(config.header)) {
            headersArray.push({ key: k, value: v as string })
          }
        }

        form.scraper[name] = {
          proxy: config.proxy || '',
          header: headersArray,
        }
      }
    }
  }
  catch (err) {
    console.error(err)
    ElMessage.error('加载设置失败')
  }
  finally {
    loading.value = false
  }
}

// 2. 保存设置并还原数据结构 (Array -> Map)
async function saveSettings() {
  try {
    await ElMessageBox.confirm('确定要保存当前修改的设置吗？', '保存确认', {
      confirmButtonText: '保存',
      cancelButtonText: '取消',
      type: 'warning',
    })

    if (systemParseError.value) {
      ElMessage.error('系统策略解析失败，已取消保存以免覆盖原配置')
      return
    }

    saving.value = true

    // 2.1 保存 System
    // 过滤空路径，并保留原始策略中的其他字段
    const cleanLibrary = form.system.game_library.map(p => p.trim()).filter(Boolean)
    const cleanAsmrLibrary = form.system.asmr_library.map(p => p.trim()).filter(Boolean)
    const cleanMangaLibrary = form.system.manga_library.map(p => p.trim()).filter(Boolean)
    const cleanBookLibrary = form.system.book_library.map(p => p.trim()).filter(Boolean)
    await policyApi.update({
      key: 'system',
      policy: JSON.stringify({
        ...rawSystem.value,
        game_library: cleanLibrary,
        asmr_library: cleanAsmrLibrary,
        manga_library: cleanMangaLibrary,
        book_library: cleanBookLibrary,
      }),
    })

    // 2.2 保存 Scraper
    const scraperPayload: Record<string, any> = {}
    for (const [name, config] of Object.entries(form.scraper)) {
      // 转换 headers 数组回对象
      const headerMap: Record<string, string> = {}
      config.header.forEach((h) => {
        if (h.key)
          headerMap[h.key] = h.value
      })

      scraperPayload[name] = {
        proxy: config.proxy,
        header: headerMap,
      }
    }
    await policyApi.update({
      key: 'scraper',
      policy: JSON.stringify(scraperPayload),
    })

    ElMessage.success('设置保存成功')
    await loadSettings() // 重新加载以确保同步
  }
  catch (e) {
    // Cancelled or Error
    if (e !== 'cancel')
      console.error(e)
  }
  finally {
    saving.value = false
  }
}

// --- 辅助操作 ---
function addLibraryPath() {
  form.system.game_library.push('')
}
function removeLibraryPath(index: number) {
  form.system.game_library.splice(index, 1)
}

function addAsmrLibraryPath() {
  form.system.asmr_library.push('')
}
function removeAsmrLibraryPath(index: number) {
  form.system.asmr_library.splice(index, 1)
}

function addMangaLibraryPath() {
  form.system.manga_library.push('')
}
function removeMangaLibraryPath(index: number) {
  form.system.manga_library.splice(index, 1)
}

function addBookLibraryPath() {
  form.system.book_library.push('')
}
function removeBookLibraryPath(index: number) {
  form.system.book_library.splice(index, 1)
}

function addHeader(scraperName: string) {
  form.scraper[scraperName].header.push({ key: '', value: '' })
}
function removeHeader(scraperName: string, index: number) {
  form.scraper[scraperName].header.splice(index, 1)
}

onMounted(() => {
  loadSettings()
})
</script>

<template>
  <div class="mx-auto max-w-5xl p-4 pb-24 text-left text-main md:p-6">
    <!-- 顶部标题 -->
    <div class="mb-8 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div class="flex items-center gap-3">
        <div class="h-11 w-11 flex shrink-0 items-center justify-center rounded-2xl from-primary to-hover bg-gradient-to-br text-text shadow-lg shadow-primary/20">
          <div i-carbon-settings-adjust class="h-5 w-5" />
        </div>
        <div>
          <h1 class="text-2xl text-main font-extrabold sm:text-3xl">
            系统设置
          </h1>
          <p class="text-sm text-muted">
            管理游戏库、漫画库、书库、ASMR 库路径与刮削器配置
          </p>
        </div>
      </div>
      <!-- 顶部保存按钮 (快捷) -->
      <el-button type="primary" size="large" class="w-full sm:w-auto" :loading="saving" @click="saveSettings">
        保存修改
      </el-button>
    </div>

    <div v-loading="loading" class="space-y-8">
      <!-- 1. 游戏库设置 -->
      <div class="overflow-hidden border border-base rounded-xl bg-card shadow-sm">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-base bg-page/50 px-4 py-4 sm:px-6">
          <h2 class="flex items-center gap-2 text-lg font-bold">
            <el-icon class="text-primary">
              <Folder />
            </el-icon>
            游戏库路径
          </h2>
          <el-button size="small" plain :icon="Plus" @click="addLibraryPath">
            添加路径
          </el-button>
        </div>

        <div class="p-4 space-y-3 sm:p-6">
          <div v-if="form.system.game_library.length === 0" class="py-4 text-center text-muted">
            暂无配置路径，请添加。
          </div>

          <div
            v-for="(_path, idx) in form.system.game_library"
            :key="idx"
            class="group flex items-center gap-3"
          >
            <div class="w-8 text-right text-sm text-muted font-mono">
              {{ idx + 1 }}
            </div>
            <el-input
              v-model="form.system.game_library[idx]"
              placeholder="请输入 NAS 中的绝对路径 (例如 /volume1/games)"
              class="flex-1"
            >
              <template #prefix>
                <el-icon><Folder /></el-icon>
              </template>
            </el-input>
            <el-button
              type="danger"
              plain
              circle
              :icon="Delete"
              class="shrink-0 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100"
              @click="removeLibraryPath(idx)"
            />
          </div>
        </div>
      </div>

      <!-- 2. ASMR 库设置 -->
      <div class="overflow-hidden border border-base rounded-xl bg-card shadow-sm">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-base bg-page/50 px-4 py-4 sm:px-6">
          <h2 class="flex items-center gap-2 text-lg font-bold">
            <el-icon class="text-primary">
              <Headset />
            </el-icon>
            ASMR 库路径
          </h2>
          <el-button size="small" plain :icon="Plus" @click="addAsmrLibraryPath">
            添加路径
          </el-button>
        </div>

        <div class="p-4 space-y-3 sm:p-6">
          <p class="text-xs text-muted">
            「导入全部」只扫描每个根目录的一级子文件夹，请将作品文件夹直接放在根目录下；文件夹名建议包含 RJ 编号（如 RJ01683351）。
          </p>

          <div v-if="form.system.asmr_library.length === 0" class="py-4 text-center text-muted">
            暂无配置路径，请添加。
          </div>

          <div
            v-for="(_path, idx) in form.system.asmr_library"
            :key="idx"
            class="group flex items-center gap-3"
          >
            <div class="w-8 text-right text-sm text-muted font-mono">
              {{ idx + 1 }}
            </div>
            <el-input
              v-model="form.system.asmr_library[idx]"
              placeholder="ASMR 库绝对路径 (例如 /home/user/Downloads/asmr)"
              class="flex-1"
            >
              <template #prefix>
                <el-icon><Folder /></el-icon>
              </template>
            </el-input>
            <el-button
              type="danger"
              plain
              circle
              :icon="Delete"
              class="shrink-0 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100"
              @click="removeAsmrLibraryPath(idx)"
            />
          </div>
        </div>
      </div>

      <!-- 3. 漫画库设置 -->
      <div class="overflow-hidden border border-base rounded-xl bg-card shadow-sm">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-base bg-page/50 px-4 py-4 sm:px-6">
          <h2 class="flex items-center gap-2 text-lg font-bold">
            <el-icon class="text-primary">
              <Notebook />
            </el-icon>
            漫画库分类路径
          </h2>
          <el-button size="small" plain :icon="Plus" @click="addMangaLibraryPath">
            添加路径
          </el-button>
        </div>

        <div class="p-4 space-y-3 sm:p-6">
          <p class="text-xs text-muted">
            每个路径是一个大分类，分类名取文件夹名（例如杂志、画集）。「导入全部」会递归扫描每个分类目录及其子目录中的压缩包（ZIP / CBZ）与 PDF 文件。
          </p>

          <div v-if="form.system.manga_library.length === 0" class="py-4 text-center text-muted">
            暂无配置路径，请添加。
          </div>

          <div
            v-for="(_path, idx) in form.system.manga_library"
            :key="idx"
            class="group flex items-center gap-3"
          >
            <div class="w-8 text-right text-sm text-muted font-mono">
              {{ idx + 1 }}
            </div>
            <el-input
              v-model="form.system.manga_library[idx]"
              placeholder="漫画分类目录绝对路径 (例如 /home/user/Books/杂志)"
              class="flex-1"
            >
              <template #prefix>
                <el-icon><Folder /></el-icon>
              </template>
            </el-input>
            <el-button
              type="danger"
              plain
              circle
              :icon="Delete"
              class="shrink-0 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100"
              @click="removeMangaLibraryPath(idx)"
            />
          </div>
        </div>
      </div>

      <!-- 4. 书库设置 -->
      <div class="overflow-hidden border border-base rounded-xl bg-card shadow-sm">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-base bg-page/50 px-4 py-4 sm:px-6">
          <h2 class="flex items-center gap-2 text-lg font-bold">
            <el-icon class="text-primary">
              <Notebook />
            </el-icon>
            书库路径
          </h2>
          <el-button size="small" plain :icon="Plus" @click="addBookLibraryPath">
            添加路径
          </el-button>
        </div>

        <div class="p-4 space-y-3 sm:p-6">
          <p class="text-xs text-muted">
            每个路径是一个书库分类，分类名取文件夹名。「导入全部」会递归扫描目录中的 EPUB、PDF、MOBI、AZW3、AZW、FB2、TXT、CBZ 文件。默认「待阅读」队列初始为空，可在书籍页手动添加书籍。
          </p>

          <div v-if="form.system.book_library.length === 0" class="py-4 text-center text-muted">
            暂无配置路径，请添加。
          </div>

          <div
            v-for="(_path, idx) in form.system.book_library"
            :key="idx"
            class="group flex items-center gap-3"
          >
            <div class="w-8 text-right text-sm text-muted font-mono">
              {{ idx + 1 }}
            </div>
            <el-input
              v-model="form.system.book_library[idx]"
              placeholder="书库目录绝对路径 (例如 /home/user/Books)"
              class="flex-1"
            >
              <template #prefix>
                <el-icon><Folder /></el-icon>
              </template>
            </el-input>
            <el-button
              type="danger"
              plain
              circle
              :icon="Delete"
              class="shrink-0 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100"
              @click="removeBookLibraryPath(idx)"
            />
          </div>
        </div>
      </div>

      <!-- 5. 刮削器设置 -->
      <div class="overflow-hidden border border-base rounded-xl bg-card shadow-sm">
        <div class="border-b border-base bg-page/50 px-4 py-4 sm:px-6">
          <h2 class="flex items-center gap-2 text-lg font-bold">
            <el-icon class="text-primary">
              <Connection />
            </el-icon>
            刮削器配置
          </h2>
        </div>

        <div class="p-0">
          <el-tabs :tab-position="isMobile ? 'top' : 'left'" class="demo-tabs custom-tabs">
            <el-tab-pane
              v-for="(config, name) in form.scraper"
              :key="name"
              :label="name"
            >
              <div class="h-full min-h-[300px] p-4 sm:p-6">
                <!-- 代理设置 -->
                <div class="mb-8">
                  <h3 class="mb-3 flex items-center gap-2 text-sm text-muted font-bold tracking-wider uppercase">
                    <el-icon><Setting /></el-icon> 代理设置 (Proxy)
                  </h3>
                  <el-input
                    v-model="config.proxy"
                    placeholder="例如: socks5://127.0.0.1:7890"
                    clearable
                  >
                    <template #prepend>
                      Proxy URL
                    </template>
                  </el-input>
                  <p class="mt-1 pl-1 text-xs text-muted">
                    留空则走环境变量，支持 http/socks5 协议。
                  </p>
                </div>

                <!-- Headers 设置 -->
                <div>
                  <div class="mb-3 flex items-center justify-between">
                    <h3 class="flex items-center gap-2 text-sm text-muted font-bold tracking-wider uppercase">
                      <el-icon><DocumentAdd /></el-icon> 请求头 (Headers)
                    </h3>
                    <el-button size="small" text bg :icon="Plus" @click="addHeader(name as string)">
                      添加 Header
                    </el-button>
                  </div>

                  <div class="border border-base rounded-lg bg-page p-4 space-y-2">
                    <div v-if="config.header.length === 0" class="py-2 text-center text-xs text-muted">
                      无自定义请求头
                    </div>

                    <div
                      v-for="(header, idx) in config.header"
                      :key="idx"
                      class="flex flex-col gap-2 sm:flex-row sm:items-center"
                    >
                      <el-input v-model="header.key" placeholder="Key (e.g. User-Agent)" class="w-full sm:w-1/3" />
                      <span class="hidden text-muted sm:inline">:</span>
                      <el-input v-model="header.value" placeholder="Value" class="min-w-0 flex-1" />
                      <el-button
                        type="danger"
                        link
                        :icon="Delete"
                        class="self-end sm:self-auto"
                        aria-label="删除请求头"
                        @click="removeHeader(name as string, idx)"
                      />
                    </div>
                  </div>
                  <p class="mt-2 flex items-center gap-1 pl-1 text-xs text-muted">
                    <el-icon><Warning /></el-icon>
                    Cookie 等敏感信息请在此配置，Key 必须唯一。
                  </p>
                </div>
              </div>
            </el-tab-pane>
          </el-tabs>
        </div>
      </div>
    </div>

    <!-- 底部悬浮保存栏 (当页面很长时很有用) -->
    <!-- <div class="fixed bottom-6 left-1/2 z-20 -translate-x-1/2">
      <transition name="el-zoom-in-bottom">
        <div v-if="true" class="flex cursor-pointer items-center gap-4 rounded-full bg-main px-6 py-3 text-white opacity-95 shadow-xl backdrop-blur transition-transform hover:scale-105 dark:bg-white dark:text-black" @click="saveSettings">
          <span class="text-sm font-bold">保存所有更改</span>
          <el-icon :class="{ 'is-loading': saving }">
            <Connection />
          </el-icon>
        </div>
      </transition>
    </div> -->
  </div>
</template>

<style scoped>
/* 优化 Tabs 样式，使其适应卡片（仅桌面侧边栏布局） */
@media (min-width: 640px) {
  :deep(.el-tabs__header) {
    margin-right: 0 !important;
    background-color: rgba(var(--c-bg-page), 0.5);
    border-right: 1px solid rgba(var(--c-border), 1);
    min-height: 400px;
  }
  :deep(.el-tabs__item) {
    text-align: left;
    padding-left: 20px !important;
    justify-content: flex-start;
  }
  :deep(.el-tabs__item.is-active) {
    background-color: rgba(var(--c-bg-card), 1);
    font-weight: bold;
    border-right: 2px solid rgba(var(--c-primary), 1);
    color: rgba(var(--c-primary), 1);
    z-index: 1;
  }
}

/* 移动端顶部标签可横向滚动 */
@media (max-width: 639px) {
  :deep(.el-tabs__nav-wrap) {
    overflow-x: auto;
  }
  :deep(.el-tabs__nav) {
    white-space: nowrap;
  }
}
/* 输入框背景适配 */
:deep(.el-input__wrapper) {
  background-color: rgba(var(--c-bg-input), 1);
  box-shadow: 0 0 0 1px rgba(var(--c-border-strong), 1) inset;
}

:deep(.el-button) {
  border-color: rgba(var(--c-border), 1);
}
:deep(.el-input-group__prepend) {
  --el-input-border-color: rgba(var(--c-border-strong), 1);
}
</style>

<route lang="yaml">
meta:
  layout: default
</route>
