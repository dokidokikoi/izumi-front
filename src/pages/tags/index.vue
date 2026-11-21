<script setup lang="ts">
import type { Tag } from '~/types'
import { CircleCheckFilled, CirclePlus, Delete, EditPen, Link, Refresh, Search } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tagApi } from '~/apis/game'
import { ETAG_NS_OPTIONS } from '~/config/etag'

// --- 列表数据 ---
const tags = ref<Tag[]>([])
const loading = ref(false)

// --- 筛选 + 分页(服务端) ---
const filterNs = ref('reclass')
const filterKey = ref('')
const PAGE_SIZE = 20
const page = ref(1)
const total = ref(0)

function getTags() {
  loading.value = true
  tagApi.list(filterNs.value, filterKey.value.trim(), page.value, PAGE_SIZE).then((res) => {
    tags.value = res.data.list
    total.value = res.data.total ?? res.data.list.length
  }).finally(() => {
    loading.value = false
  })
}

// 筛选条件变化:防抖后回到第一页重新查询
let filterTimer: ReturnType<typeof setTimeout> | undefined
watch([filterNs, filterKey], () => {
  clearTimeout(filterTimer)
  filterTimer = setTimeout(() => {
    page.value = 1
    getTags()
  }, 300)
})

// 翻页
watch(page, getTags)

onMounted(getTags)

// --- 同步 ETag(拉取 EhTagTranslation 标签库) ---
const syncing = ref(false)

function syncETag() {
  syncing.value = true
  tagApi.sync().then((res) => {
    const { created = 0, updated = 0, total = 0 } = res.data || {}
    ElMessage.success(`ETag 同步完成：新增 ${created}，更新 ${updated}，共 ${total} 条`)
  }).catch((err) => {
    if (err?.isAxiosError)
      ElMessage.error('ETag 同步失败，请稍后重试')
  }).finally(() => {
    syncing.value = false
  })
}

// --- 新增 ---
const showCreate = ref(false)
const createName = ref('')

function createTag() {
  const name = createName.value.trim()
  if (!name) {
    ElMessage.warning('请输入标签名')
    return
  }
  tagApi.create(name).then(() => {
    ElMessage.success('创建成功')
    showCreate.value = false
    createName.value = ''
    getTags()
  })
}

// --- 重命名(行内编辑) ---
const editingId = ref<number | null>(null)
const editingNs = ref('')
const editingKey = ref('')
const editingName = ref('')

function startEdit(tag: Tag) {
  editingId.value = tag.id
  editingNs.value = tag.ns
  editingKey.value = tag.key
  editingName.value = tag.name
}

function cancelEdit() {
  editingId.value = null
  editingNs.value = ''
  editingKey.value = ''
  editingName.value = ''
}

function confirmEdit() {
  const ns = editingNs.value.trim()
  const key = editingKey.value.trim()
  const name = editingName.value.trim()
  if (!name) {
    ElMessage.warning('标签名不能为空')
    return
  }
  const tag = tags.value.find(t => t.id === editingId.value)
  if (!tag)
    return
  if (ns === tag.ns && key === tag.key && name === tag.name) {
    cancelEdit()
    return
  }
  tagApi.update({ id: tag.id, ns, key, name }).then(() => {
    tag.ns = ns
    tag.key = key
    tag.name = name
    ElMessage.success('已更新')
    cancelEdit()
  })
}

// --- 删除 ---
function removeTag(tag: Tag) {
  ElMessageBox.confirm(
    `确定删除标签「${tag.name}」吗?已使用该标签的游戏将同时移除。`,
    '删除确认',
    { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' },
  ).then(() => {
    tagApi.delete([String(tag.id)]).then(() => {
      tags.value = tags.value.filter(t => t.id !== tag.id)
      ElMessage.success('已删除')
    })
  }).catch(() => {})
}

// --- ETag 匹配(标签统一化) ---
const showMatch = ref(false)
const matchTag = ref<Tag | null>(null) // 当前正在匹配的标签

function openMatch(tag: Tag) {
  matchTag.value = tag
  showMatch.value = true
}

function onMatched() {
  getTags()
}
</script>

<template>
  <div class="mx-auto max-w-5xl p-6 pb-24">
    <!-- 顶部标题 -->
    <div class="mb-8 flex items-end justify-between">
      <div>
        <h1 class="mb-2 text-3xl text-main font-extrabold">
          标签管理
        </h1>
        <p class="text-sm text-muted">
          共 {{ total }} 个标签
        </p>
      </div>
      <div class="flex items-center gap-2">
        <el-button
          :icon="Refresh"
          :loading="syncing"
          @click="syncETag"
        >
          同步 ETag
        </el-button>
        <el-button
          type="primary"
          :icon="CirclePlus"
          class="rounded-xl shadow-blue-500/25 shadow-lg"
          @click="showCreate = true"
        >
          新建标签
        </el-button>
      </div>
    </div>

    <!-- 筛选栏 -->
    <div class="mb-6 flex flex-wrap items-center gap-2">
      <el-select
        v-model="filterNs"
        clearable
        filterable
        allow-create
        default-first-option
        placeholder="命名空间"
        class="w-40"
      >
        <el-option v-for="ns in ETAG_NS_OPTIONS" :key="ns" :label="ns" :value="ns" />
      </el-select>
      <el-input
        v-model="filterKey"
        placeholder="筛选 key..."
        clearable
        :prefix-icon="Search"
        class="w-48"
      />
    </div>

    <!-- 标签列表 -->
    <div class="rounded-2xl bg-white/80 p-4 shadow-sm backdrop-blur-sm dark:bg-gray-800/60 md:p-6">
      <el-table
        v-loading="loading"
        :data="tags"
        stripe
        :header-cell-style="{ background: 'transparent' }"
      >
        <el-table-column prop="ns" label="命名空间" min-width="130">
          <template #default="{ row }">
            <el-select
              v-if="editingId === row.id"
              v-model="editingNs"
              size="small"
              filterable
              allow-create
              default-first-option
              placeholder="ns"
            >
              <el-option v-for="ns in ETAG_NS_OPTIONS" :key="ns" :label="ns" :value="ns" />
            </el-select>
            <span v-else class="text-sm text-gray-500 dark:text-gray-400">{{ row.ns || '-' }}</span>
          </template>
        </el-table-column>

        <el-table-column prop="key" label="Key" min-width="150">
          <template #default="{ row }">
            <el-input
              v-if="editingId === row.id"
              v-model="editingKey"
              size="small"
              placeholder="key"
              @keyup.enter="confirmEdit"
              @keyup.esc="cancelEdit"
            />
            <code v-else class="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600 dark:bg-gray-700 dark:text-gray-300">{{ row.key || '-' }}</code>
          </template>
        </el-table-column>

        <el-table-column label="名称" min-width="200">
          <template #default="{ row }">
            <template v-if="editingId === row.id">
              <el-input
                v-model="editingName"
                size="small"
                placeholder="标签名"
                @keyup.enter="confirmEdit"
                @keyup.esc="cancelEdit"
              />
            </template>
            <template v-else>
              <span class="rounded-full from-indigo-50 to-blue-50 bg-gradient-to-r px-3 py-1 text-xs text-indigo-700 font-semibold dark:from-indigo-900/40 dark:to-blue-900/40 dark:text-indigo-300">
                # {{ row.name }}
              </span>
            </template>
          </template>
        </el-table-column>

        <!-- <el-table-column label="创建时间" min-width="170">
          <template #default="{ row }">
            <span class="text-sm text-gray-400">{{ formatDate(row.created_at) }}</span>
          </template>
        </el-table-column> -->

        <el-table-column label="操作" width="220" align="right">
          <template #default="{ row }">
            <template v-if="editingId === row.id">
              <el-button size="small" type="primary" :icon="CircleCheckFilled" @click="confirmEdit">
                保存
              </el-button>
              <el-button size="small" @click="cancelEdit">
                取消
              </el-button>
            </template>
            <template v-else>
              <el-button size="small" type="primary" link :icon="Link" @click="openMatch(row)">
                匹配
              </el-button>
              <el-button size="small" type="primary" link :icon="EditPen" @click="startEdit(row)">
                重命名
              </el-button>
              <el-button size="small" type="danger" link :icon="Delete" @click="removeTag(row)">
                删除
              </el-button>
            </template>
          </template>
        </el-table-column>

        <!-- 空状态 -->
        <template #empty>
          <div class="flex flex-col items-center py-12 text-gray-300 dark:text-gray-600">
            <div i="carbon-tag" class="mb-3 h-12 w-12" />
            <span class="text-sm">{{ filterNs || filterKey ? '没有匹配的标签' : '暂无标签,点击右上角新建' }}</span>
          </div>
        </template>
      </el-table>

      <!-- 分页 -->
      <div class="mt-4 flex justify-center">
        <el-pagination
          v-model:current-page="page"
          :total="total"
          :page-size="PAGE_SIZE"
          :pager-count="7"
          background
          layout="prev, pager, next, total"
          hide-on-single-page
        />
      </div>
    </div>

    <!-- 新建标签弹窗 -->
    <el-dialog v-model="showCreate" title="新建标签" width="400px" center>
      <el-input
        v-model="createName"
        placeholder="输入标签名"
        maxlength="50"
        clearable
        @keyup.enter="createTag"
      />
      <template #footer>
        <div class="flex justify-center gap-4">
          <el-button @click="showCreate = false">
            取消
          </el-button>
          <el-button type="primary" @click="createTag">
            创建
          </el-button>
        </div>
      </template>
    </el-dialog>

    <!-- ETag 匹配弹窗(标签统一化) -->
    <TagMatchDialog v-model:visible="showMatch" :tag="matchTag" @matched="onMatched" />
  </div>
</template>

<style scoped>
/* @unocss/reset 的 button[type="button"] 背景规则与 .el-button 同特异度且更靠后，
   会把实心主按钮背景重置为透明；这里补回与项目其他页面一致的渐变样式。 */
:deep(.el-button--primary:not(.is-link):not(.is-text)) {
  border: none;
  background: linear-gradient(135deg, theme('colors.blue.500'), theme('colors.indigo.500'));
}

:deep(.el-button--primary:not(.is-link):not(.is-text):hover) {
  background: linear-gradient(135deg, theme('colors.blue.600'), theme('colors.indigo.600'));
  box-shadow: 0 4px 12px rgba(59, 130, 246, 0.4);
  transform: translateY(-1px);
}
</style>
