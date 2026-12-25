<script setup lang="ts">
import type { LinkTypeKey } from '~/config/link'
import type { Character, Game, GameInstance, Link, Tag } from '~/types'
import {
  ArrowDown,
  ArrowRight,
  Close,
  Delete,
  Document,
  Edit,
  MagicStick,
  Plus,
} from '@element-plus/icons-vue'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { gameApi } from '~/apis/game'
import GameRescrapeDialog from '~/components/game/GameRescrapeDialog.vue'
import { useGameDetail } from '~/composables/useGameDetail'
import { languageEnum, platformEnum } from '~/config/enum'
import { linkTypeEnum, linkTypeOrder, linkTypeVisual, normalizeLinkType } from '~/config/link'
import { imageUrl } from '~/utils/image'

const route = useRoute()
const router = useRouter()

// --- 核心数据(数据层见 composables/useGameDetail.ts) ---
const gameId = computed(() => Number((route.params as { id: number }).id))
const {
  gameStore,
  game,
  gameIns,
  editGame,
  editGameIns,
  categories,
  brands,
  tags,
  getGame,
  getIns,
  getCategories,
  getSeries,
  getTags,
  getBrands,
} = useGameDetail(gameId)

// --- 编辑状态数据 ---
const createGameIns = ref<Partial<GameInstance>>({ game_id: Number(gameId.value) })
const editGameCharacterIdx = ref(0)
const editGameStaffIdx = ref(0)

// --- UI 状态控制 ---
const activeTab = ref('角色')
const tabs = ['角色', '图片集', '参与成员', '相关链接', '其他信息']
const isStoryExpanded = ref(false)
const showUpdate = ref(false)
const showAddGameIns = ref(false)
const showCharacterEdit = ref(false)
const showStaffEdit = ref(false)
const showRescrape = ref(false)

function onRescraped(updated: Game) {
  game.value = updated
  editGame.value = structuredClone(updated)
  gameStore.gameName = updated.name || ''
  getCategories()
  getSeries()
  getTags()
  getBrands()
  showRescrape.value = false
}

function goto(path: string) {
  const { href } = router.resolve(path)
  window.open(href, '_blank')
}

// 标签匹配 ETag 后同步本地数据（标签 id 不变，名称/命名空间可能变化）
function onTagMatched(tag: Pick<Tag, 'id' | 'ns' | 'key' | 'name' | 'intro'>) {
  const apply = (t: Tag) => {
    if (t.id === tag.id)
      Object.assign(t, tag)
  }
  game.value.tags?.forEach(apply)
  editGame.value.tags?.forEach(apply)
  tags.value.forEach(apply)
}

// --- 相关链接按 type 分组 ---
const groupedLinks = computed(() => {
  const buckets = new Map<LinkTypeKey, Link[]>()
  for (const link of game.value.links ?? []) {
    const type = normalizeLinkType(link.type)
    const bucket = buckets.get(type)
    if (bucket)
      bucket.push(link)
    else
      buckets.set(type, [link])
  }

  return linkTypeOrder
    .map(type => ({
      type,
      label: linkTypeEnum[type],
      visual: linkTypeVisual[type],
      links: buckets.get(type) ?? [],
    }))
    .filter(group => group.links.length > 0)
})

function addLink() {
  if (!editGame.value.links)
    editGame.value.links = []
  editGame.value.links.push({ name: '', url: '', type: 'source' })
}

function removeLink(index: number) {
  editGame.value.links?.splice(index, 1)
}

function updateLinkType(link: Link, value: unknown) {
  link.type = typeof value === 'string' ? value : ''
}

function getUploadUrl() {
  const prefix = import.meta.env.VITE_API_BASE || window.location.origin.concat('/api')
  return prefix.concat('/file/upload')
}

// --- 更新逻辑 ---
async function updateGame() {
  for (const ins of editGameIns.value) {
    await gameApi.updateGameIns(ins)
  }
  getIns()
  gameApi.update(editGame.value).then(() => {
    showUpdate.value = false
    game.value = structuredClone(editGame.value)
    getGame()
  }).finally(() => {
    gameStore.showEdit = false
  })
}

function addGameIns() {
  gameApi.createGameIns(createGameIns.value).then(() => {
    createGameIns.value = {}
    getIns()
    showAddGameIns.value = false
  })
}

// --- 角色/Staff 操作逻辑 ---
function addCharacter() {
  if (!editGame.value.characters)
    editGame.value.characters = []
  editGame.value.characters.unshift({
    id: 0,
    name: '',
    alias: [],
    cover: '',
    images: [],
    tags: [],
    summary: '',
    gender: '',
    relation: '',
    cv: { id: 0, name: '', alias: [], cover: '', images: [], tags: [], summary: '', gender: '', relation: [], created_at: '', updated_at: '' },
    games: [],
    created_at: '',
    updated_at: '',
    weight: 1,
    personal_info: {},
  })
  activeTab.value = '角色'
}

function addStaff() {
  if (!editGame.value.staff)
    editGame.value.staff = []
  editGame.value.staff.unshift({
    id: 0,
    name: '',
    alias: [],
    cover: '',
    images: [],
    tags: [],
    summary: '',
    gender: '',
    relation: [],
    created_at: '',
    updated_at: '',
  })
  activeTab.value = '参与成员'
}

// --- 角色详情弹窗控制 ---
const showCharacterModal = ref(false)
const selectedCharacter = ref<Character | null>(null)
function openCharacterDetail(char: Character) {
  selectedCharacter.value = char
  showCharacterModal.value = true
}

// --- 图片集上传 ---
function handleImageUploadSuccess(res: any) {
  if (!editGame.value.images) {
    editGame.value.images = []
  }
  editGame.value.images.unshift(res.data.path)
}

function rmImage(img: string) {
  editGame.value.images = editGame.value.images?.filter(t => t !== img)
}
</script>

<template>
  <!-- 全局容器：相对定位，用于放置背景 -->
  <div class="relative min-h-screen w-full from-page via-card to-page bg-gradient-to-b pb-24 text-main">
    <!-- === 顶部 Banner (Hero Section) === -->
    <GameHero v-model:edit-game="editGame" :game="game" :show-edit="gameStore.showEdit" />

    <!-- 2. 主要内容区域 -->
    <div class="relative z-10 mx-auto max-w-[1600px] w-full px-4 md:px-8">
      <!-- 紧凑信息横条（替代侧边栏） -->
      <GameMetaBar
        v-model:edit-game="editGame"
        :game="game"
        :show-edit="gameStore.showEdit"
        @goto="goto"
      />

      <!-- 核心内容：xl 及以上左右双栏，移动端保持元信息在前、简介/Tabs 在后 -->
      <div class="grid mt-4 gap-4 2xl:grid-cols-[minmax(0,1fr)_420px] xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
        <!-- 左栏：简介 + Tabs -->
        <div class="order-2 min-w-0 xl:order-1 xl:col-start-1 xl:row-start-1 space-y-4">
          <!-- 4. 简介 (带折叠) -->
          <div class="relative overflow-hidden rounded-2xl bg-card/80 p-4 shadow-sm backdrop-blur-sm sm:p-5">
            <div class="mb-3 flex items-center gap-2.5">
              <div class="rounded-lg from-primary to-hover bg-gradient-to-br p-1.5">
                <el-icon :size="17" class="text-text">
                  <Document />
                </el-icon>
              </div>
              <h3 class="text-sm text-main font-bold tracking-wider uppercase">
                游戏简介
              </h3>
            </div>
            <div v-if="!gameStore.showEdit">
              <div
                class="story-prose prose-sm max-w-none overflow-hidden text-left leading-relaxed transition-all duration-300 prose dark:prose-invert"
                :class="isStoryExpanded ? '' : 'line-clamp-[12] max-h-[340px]'"
                v-html="game?.story || '<span class=\'text-faint italic\'>暂无简介</span>'"
              />
              <div v-if="!isStoryExpanded && (game.story?.length || 0) > 100" class="absolute bottom-0 left-0 h-16 w-full flex items-end justify-center rounded-b-2xl from-card via-card/90 to-transparent bg-gradient-to-t pb-4">
                <button class="group inline-flex items-center gap-2 rounded-full from-primary to-hover bg-gradient-to-r px-5 py-2 text-xs text-text font-semibold shadow-lg shadow-primary/20 transition-all hover:scale-105 hover:shadow-primary/20 hover:shadow-xl" @click="isStoryExpanded = true">
                  <span>展开阅读全文</span>
                  <el-icon class="transition-transform group-hover:translate-y-0.5">
                    <ArrowDown />
                  </el-icon>
                </button>
              </div>
              <div v-else-if="isStoryExpanded" class="mt-4 text-center">
                <button class="text-xs text-main font-medium hover:text-main" @click="isStoryExpanded = false">
                  收起简介
                </button>
              </div>
            </div>
            <el-input v-else v-model="editGame.story" type="textarea" :rows="10" placeholder="输入简介..." />
          </div>

          <!-- 5. Tabs 导航与内容 -->
          <div>
            <!-- Sticky Tab Header(胶囊式) -->
            <div class="sticky top-0 z-20 border-b border-base/60 bg-card/75 py-2 backdrop-blur-md">
              <div class="no-scrollbar flex gap-1.5 overflow-x-auto" role="tablist">
                <button
                  v-for="tab in tabs" :key="tab" role="tab" :aria-selected="activeTab === tab"
                  class="whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all focus-visible:outline-2 focus-visible:outline-primary"
                  :class="activeTab === tab
                    ? 'from-primary to-hover bg-gradient-to-r text-text shadow-md shadow-primary/20'
                    : 'text-muted hover:bg-input hover:text-primary'"
                  @click="activeTab = tab"
                >
                  {{ tab }}
                </button>
              </div>
            </div>

            <!-- Tab Contents -->
            <div class="min-h-[260px] pt-4">
              <!-- 角色 Tab -->
              <div v-show="activeTab === '角色'" class="animate-fade-in">
                <div v-if="gameStore.showEdit" class="mb-4 flex justify-end">
                  <el-button type="primary" :icon="Plus" class="rounded-xl shadow-lg shadow-primary/20" @click="addCharacter">
                    添加角色
                  </el-button>
                </div>

                <!-- 空状态 -->
                <div v-if="!(gameStore.showEdit ? editGame.characters : game.characters)?.length" class="flex flex-col items-center justify-center border border-base rounded-2xl border-dashed py-12 text-muted">
                  <div i="carbon-user-avatar-filled-alt" class="mb-3 h-12 w-12" />
                  <span class="text-sm">暂无角色信息</span>
                </div>

                <div class="grid grid-cols-2 gap-3 2xl:grid-cols-6 lg:grid-cols-4 sm:grid-cols-3 xl:grid-cols-5">
                  <CharacterCard
                    v-for="(char, idx) in (gameStore.showEdit ? editGame.characters : game.characters)"
                    :key="`${char.id}-${idx}`"
                    :char="char"
                    :show-edit="gameStore.showEdit"
                    @open="openCharacterDetail"
                    @edit="showCharacterEdit = true; editGameCharacterIdx = idx"
                    @remove="() => { if (editGame.characters) editGame.characters.splice(idx, 1) }"
                  />
                </div>
              </div>

              <!-- 图片集 Tab -->
              <div v-show="activeTab === '图片集'" class="animate-fade-in">
                <div class="grid grid-cols-2 gap-3 2xl:grid-cols-5 lg:grid-cols-4 sm:grid-cols-3">
                  <div v-if="gameStore.showEdit" class="group relative aspect-video flex cursor-pointer items-center justify-center border-2 border-base rounded-2xl border-dashed bg-page transition hover:border-primary/30 hover:bg-primary/8">
                    <Upload
                      :action="getUploadUrl()"
                      class="h-full w-full"
                      @success="handleImageUploadSuccess"
                    >
                      <div class="h-full flex flex-col items-center justify-center gap-2">
                        <div class="rounded-full bg-input p-3 transition-colors group-hover:bg-primary/10 group-hover:bg-primary/8">
                          <Plus class="text-faint transition-colors group-hover:text-primary" :size="24" />
                        </div>
                        <span class="text-sm text-main font-medium transition-colors group-hover:text-primary">添加图片</span>
                      </div>
                    </Upload>
                  </div>
                  <!-- 空状态 -->
                  <div v-if="!(gameStore.showEdit ? editGame.images : game.images)?.length && !gameStore.showEdit" class="col-span-full flex flex-col items-center justify-center border border-base rounded-2xl border-dashed py-16 text-muted">
                    <div i="carbon-image" class="mb-3 h-12 w-12" />
                    <span class="text-sm">暂无图片,敬请期待</span>
                  </div>
                  <div v-for="(img, i) in (gameStore.showEdit ? editGame.images : game.images)" :key="i" class="group relative aspect-video cursor-pointer overflow-hidden rounded-2xl bg-input">
                    <el-image
                      :src="imageUrl(img)"
                      class="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
                      fit="cover"

                      hide-on-click-modal preview-teleported
                      :preview-src-list="(gameStore.showEdit ? editGame.images : game.images)?.map(u => imageUrl(u))"
                      :initial-index="i"
                      loading="lazy"
                    />
                    <!-- 悬停遮罩：不拦截点击,保证 el-image 预览可正常打开 -->
                    <div class="pointer-events-none absolute inset-0 bg-black/0 transition-colors duration-300 group-hover:bg-black/20" />
                    <button
                      v-if="gameStore.showEdit"
                      class="absolute right-2 top-2 h-9 w-9 flex items-center justify-center rounded-full bg-card/90 opacity-100 shadow-lg transition-all hover:bg-error hover:text-text sm:opacity-0 sm:group-hover:opacity-100"
                      aria-label="删除图片"
                      @click="rmImage(img)"
                    >
                      <Delete :size="14" />
                    </button>
                  </div>
                </div>
              </div>

              <!-- 参与成员 Tab -->
              <div v-show="activeTab === '参与成员'" class="animate-fade-in rounded-2xl bg-card/80 p-4 shadow-sm backdrop-blur-sm">
                <div v-if="gameStore.showEdit" class="mb-4 flex justify-end">
                  <el-button type="primary" :icon="Plus" class="rounded-xl shadow-lg shadow-primary/20" @click="addStaff">
                    添加成员
                  </el-button>
                </div>
                <div class="space-y-5">
                  <div v-for="(_, roleName) in { writer: '剧本', painter: '原画', cv: '声优', music: '音乐' }" :key="roleName">
                    <div class="mb-2.5 flex items-center gap-3">
                      <div class="h-px flex-1 from-primary to-transparent bg-gradient-to-r" />
                      <h4 class="px-3 text-center text-xs text-main font-bold tracking-widest uppercase">
                        {{ roleName }}
                      </h4>
                      <div class="h-px flex-1 from-primary to-transparent bg-gradient-to-l" />
                    </div>
                    <div class="flex flex-wrap gap-2.5">
                      <template v-for="(s, idx) in (gameStore.showEdit ? editGame.staff : game.staff)" :key="`${s.id}-${idx}`">
                        <div v-if="s.relation.includes(roleName as any)" class="group flex items-center gap-2.5 border border-base/60 rounded-xl from-input to-card bg-gradient-to-br px-3 py-2 transition-all hover:shadow-md">
                          <el-avatar :size="34" :src="imageUrl(s.cover)" class="ring-2 ring-white" />
                          <span class="text-sm text-main font-semibold">{{ s.name }}</span>
                          <div v-if="gameStore.showEdit" class="flex gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
                            <el-button size="small" type="primary" link :icon="Edit" @click="showStaffEdit = true; editGameStaffIdx = idx" />
                            <el-button size="small" type="danger" link :icon="Close" @click="editGame.staff?.splice(idx, 1)" />
                          </div>
                        </div>
                      </template>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 相关链接 Tab -->
              <div v-show="activeTab === '相关链接'" class="animate-fade-in">
                <div v-if="!gameStore.showEdit" class="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span class="text-xs text-muted">
                    共 {{ game.links?.length ?? 0 }} 个相关链接
                  </span>
                  <el-button size="small" :icon="MagicStick" @click="showRescrape = true">
                    重新刮削
                  </el-button>
                </div>
                <template v-if="!gameStore.showEdit">
                  <!-- 空状态 -->
                  <div v-if="!game.links?.length" class="flex flex-col items-center justify-center border border-base rounded-2xl border-dashed bg-card/80 py-16 text-muted shadow-sm backdrop-blur-sm">
                    <div i="carbon-link" class="mb-3 h-12 w-12" />
                    <span class="text-sm">暂无相关链接</span>
                  </div>

                  <!-- 按类型分组 -->
                  <div v-else class="space-y-4">
                    <section
                      v-for="group in groupedLinks"
                      :key="group.type"
                      class="rounded-2xl bg-card/80 p-4 shadow-sm backdrop-blur-sm"
                      :aria-labelledby="`links-${group.type}`"
                    >
                      <!-- 分组标题：图标 + 名称 + 数量 -->
                      <div class="mb-3 flex items-center gap-2.5">
                        <div class="rounded-lg bg-gradient-to-br p-1.5" :class="group.visual.iconBg">
                          <el-icon :size="16" class="text-white">
                            <component :is="group.visual.icon" />
                          </el-icon>
                        </div>
                        <h4 :id="`links-${group.type}`" class="text-xs text-main font-bold tracking-wider uppercase">
                          {{ group.label }}
                        </h4>
                        <span class="rounded-full bg-input px-2 py-0.5 text-[11px] text-main font-semibold">
                          {{ group.links.length }}
                        </span>
                        <div class="h-px flex-1 from-input to-transparent bg-gradient-to-r" />
                      </div>

                      <div class="grid grid-cols-1 gap-3 2xl:grid-cols-3 md:grid-cols-2">
                        <a
                          v-for="(link, idx) in group.links"
                          :key="`${link.url}-${idx}`"
                          :href="link.url"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="group flex items-center gap-3 border border-base rounded-xl p-3 transition-all hover:border-primary/30 hover:shadow-lg hover:shadow-primary/20 focus-visible:outline-2 focus-visible:outline-primary"
                        >
                          <div class="rounded-lg bg-gradient-to-br p-2.5 text-white shadow-md transition-transform group-hover:scale-110" :class="group.visual.iconBg">
                            <el-icon :size="18">
                              <component :is="group.visual.icon" />
                            </el-icon>
                          </div>
                          <div class="min-w-0 flex-1">
                            <div class="text-left text-main font-bold transition-colors dark:text-white group-hover:text-primary">
                              {{ link.name || link.url || '未命名链接' }}
                            </div>
                            <div class="max-w-[200px] truncate text-left text-xs text-muted">
                              {{ link.url }}
                            </div>
                          </div>
                          <el-icon class="text-faint transition-transform group-hover:translate-x-1 group-hover:text-primary">
                            <ArrowRight />
                          </el-icon>
                        </a>
                      </div>
                    </section>
                  </div>
                </template>

                <!-- 编辑态：平铺列表 + 类型选择器 -->
                <div v-else class="rounded-2xl bg-card/80 p-4 shadow-sm backdrop-blur-sm">
                  <div
                    v-for="(link, index) in editGame.links"
                    :key="index"
                    class="mb-3 flex flex-col gap-2 border border-base/70 rounded-xl p-2 sm:flex-row sm:items-center"
                  >
                    <el-select
                      :model-value="normalizeLinkType(link.type)"
                      size="small"
                      aria-label="链接类型"
                      class="w-full shrink-0 sm:w-28"
                      @update:model-value="updateLinkType(link, $event)"
                    >
                      <el-option v-for="key in linkTypeOrder" :key="key" :label="linkTypeEnum[key]" :value="key" />
                    </el-select>
                    <el-input v-model="link.name" placeholder="名称" class="flex-1" />
                    <el-input v-model="link.url" placeholder="URL" class="flex-[2]" />
                    <el-button type="danger" :icon="Delete" circle aria-label="删除链接" @click="removeLink(index)" />
                  </div>
                  <el-button type="primary" plain :icon="Plus" class="w-full rounded-xl" @click="addLink">
                    添加链接
                  </el-button>
                </div>
              </div>

              <!-- 其他信息 Tab -->
              <div v-show="activeTab === '其他信息'" class="animate-fade-in rounded-2xl bg-card/80 p-4 shadow-sm backdrop-blur-sm">
                <div v-if="!gameStore.showEdit && game.other_info" class="prose-sm max-w-none prose dark:prose-invert" v-html="game.other_info" />
                <div v-else-if="!gameStore.showEdit" class="flex flex-col items-center justify-center border border-base rounded-2xl border-dashed py-12 text-muted">
                  <div i="carbon-document-blank" class="mb-3 h-12 w-12" />
                  <span class="text-sm">暂无其他信息</span>
                </div>
                <el-input v-else v-model="editGame.other_info" type="textarea" :rows="8" />
              </div>
            </div>
          </div>
        </div>

        <!-- 右栏：元信息 / 版本 / 标签 -->
        <aside class="order-1 min-w-0 xl:order-2 xl:col-start-2 xl:row-start-1 space-y-4">
          <!-- 品牌 / 分类元信息 -->
          <GameMetaCard
            v-model:edit-game="editGame"
            :game="game"
            :show-edit="gameStore.showEdit"
            :brands="brands"
            :categories="categories"
            @goto="goto"
          />

          <!-- 游戏版本 -->
          <GameVersionCard
            v-model:edit-game-ins="editGameIns"
            :game-ins="gameIns"
            :show-edit="gameStore.showEdit"
            @add-ins="showAddGameIns = true"
          />

          <!-- 标签云 (带折叠功能) -->
          <GameTagCloud
            v-model:edit-game="editGame"
            v-model:tags="tags"
            :game="game"
            :show-edit="gameStore.showEdit"
            @goto="goto"
            @tag-matched="onTagMatched"
          />
        </aside>
      </div>
    </div>

    <!-- 弹窗组件 -->
    <el-dialog v-model="showUpdate" title="更新确认" width="min(400px, calc(100vw - 32px))" center>
      <span class="block py-4 text-center text-lg">确认保存所有修改吗？</span>
      <template #footer>
        <div class="flex justify-center gap-4">
          <el-button @click="showUpdate = false">
            取消
          </el-button>
          <el-button type="primary" @click="updateGame">
            确认保存
          </el-button>
        </div>
      </template>
    </el-dialog>

    <el-dialog v-model="showAddGameIns" title="添加游戏资源" width="min(500px, calc(100vw - 32px))">
      <div class="px-2 space-y-4">
        <el-input v-model="createGameIns.path" placeholder="路径">
          <template #prepend>
            路径
          </template>
        </el-input>
        <el-input v-model="createGameIns.version" placeholder="版本">
          <template #prepend>
            版本
          </template>
        </el-input>
        <el-select v-model="createGameIns.platform" multiple placeholder="平台" class="w-full">
          <el-option v-for="(v, k) in platformEnum" :key="k" :value="k" :label="v" />
        </el-select>
        <el-select v-model="createGameIns.language" multiple placeholder="语言" class="w-full">
          <el-option v-for="(v, k) in languageEnum" :key="k" :value="k" :label="v" />
        </el-select>
        <el-input v-model="createGameIns.comment" type="textarea" placeholder="备注" />
      </div>
      <template #footer>
        <div class="flex justify-end gap-2">
          <el-button @click="showAddGameIns = false">
            取消
          </el-button><el-button type="primary" @click="addGameIns">
            添加
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>

  <!-- 角色详情弹窗 -->
  <CharacterDetailDialog v-model="showCharacterModal" :character="selectedCharacter" />

  <!-- 重新刮削弹窗 -->
  <GameRescrapeDialog v-model="showRescrape" :game="game" @rescraped="onRescraped" />

  <!-- 角色/成员编辑抽屉(共用组件) -->
  <EntityEditDrawer
    v-model="showCharacterEdit"
    :edit-game="editGame"
    :index="editGameCharacterIdx"
    :original-cover="game.characters?.[editGameCharacterIdx]?.cover"
    type="character"
  />
  <EntityEditDrawer
    v-model="showStaffEdit"
    :edit-game="editGame"
    :index="editGameStaffIdx"
    :original-cover="game.staff?.[editGameStaffIdx]?.cover"
    type="staff"
  />

  <!-- 浮动操作按钮(编辑/保存) -->
  <div class="fixed bottom-24 right-6 z-20 flex flex-col items-center gap-3">
    <el-tooltip content="使用相关链接重新刮削" placement="left" :show-after="300">
      <button
        v-if="!gameStore.showEdit"
        class="h-12 flex cursor-pointer items-center gap-2 border border-base rounded-full bg-card/90 px-4 text-muted shadow-lg backdrop-blur-sm transition-all hover:scale-105 hover:border-primary/30 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
        aria-label="重新刮削"
        @click="showRescrape = true"
      >
        <el-icon :size="18">
          <MagicStick />
        </el-icon>
        <span class="text-sm font-medium">重新刮削</span>
      </button>
    </el-tooltip>
    <el-tooltip content="保存修改" placement="left" :show-after="300">
      <button
        v-if="gameStore.showEdit"
        class="h-12 w-12 flex cursor-pointer items-center justify-center rounded-full from-primary to-hover bg-gradient-to-br text-text shadow-lg shadow-primary/20 transition-all hover:scale-110 focus-visible:outline-2 focus-visible:outline-primary"
        aria-label="保存修改"
        @click="showUpdate = true"
      >
        <div i="carbon-save" class="h-5 w-5" />
      </button>
    </el-tooltip>
    <el-tooltip :content="gameStore.showEdit ? '退出编辑' : '编辑游戏'" placement="left" :show-after="300">
      <button
        class="h-12 w-12 flex cursor-pointer items-center justify-center border border-base rounded-full bg-card/90 text-muted shadow-lg backdrop-blur-sm transition-all hover:scale-110 hover:border-primary/30 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
        :aria-label="gameStore.showEdit ? '退出编辑' : '编辑游戏'"
        @click="gameStore.showEdit = !gameStore.showEdit"
      >
        <div i="carbon-edit" class="h-5 w-5" />
      </button>
    </el-tooltip>
  </div>
</template>

<style scoped>
/* 简介正文:加深 prose 默认正文色,保证与卡片背景的对比度 */
.story-prose {
  --tw-prose-body: rgba(var(--c-text-main), 1);
  --tw-prose-quotes: rgba(var(--c-text-muted), 1);
}

/* 隐藏滚动条但允许滚动 */
.no-scrollbar::-webkit-scrollbar {
  display: none;
}
.no-scrollbar {
  -ms-overflow-style: none;
  scrollbar-width: none;
}

/* 淡入动画 */
.animate-fade-in {
  animation: fadeIn 0.4s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* Element Plus 样式覆盖 */
:deep(.el-input__wrapper) {
  background-color: transparent;
  box-shadow: 0 0 0 1px rgba(var(--c-border), 1) inset;
  border-radius: 0.5rem;
  transition: all 0.2s;
}

:deep(.el-input__wrapper:hover) {
  box-shadow: 0 0 0 1px rgba(var(--c-primary), 0.8) inset;
}

:deep(.el-input.is-focus .el-input__wrapper) {
  box-shadow: 0 0 0 2px rgba(var(--c-primary), 1) inset;
}

:deep(.el-input__inner) {
  color: rgba(var(--c-text-muted), 1);
}

:deep(.el-select__wrapper) {
  background-color: transparent;
  box-shadow: 0 0 0 1px rgba(var(--c-border), 1) inset;
  border-radius: 0.5rem;
}

:deep(.el-textarea__inner) {
  background-color: transparent;
  border-color: rgba(var(--c-border), 1);
  border-radius: 0.5rem;
  color: rgba(var(--c-text-muted), 1);
}

:deep(.el-textarea__inner:focus) {
  border-color: rgba(var(--c-primary), 1);
}

:deep(.el-button) {
  border-radius: 0.5rem;
  font-weight: 500;
  transition: all 0.2s;
}

:deep(.el-button--primary) {
  background: linear-gradient(135deg, rgba(var(--c-primary), 1), rgba(var(--c-primary-hover), 1));
  border: none;
}

:deep(.el-button--primary:hover) {
  background: linear-gradient(135deg, rgba(var(--c-primary-hover), 1), rgba(var(--c-primary-hover), 1));
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(var(--c-primary), 0.4);
}

:deep(.el-button--primary.is-plain) {
  background: transparent;
  border-color: rgba(var(--c-primary), 1);
  color: rgba(var(--c-primary), 1);
}

:deep(.el-button--primary.is-plain:hover) {
  background: rgba(var(--c-primary), 0.08);
}

/* 实心危险按钮：@unocss/reset 会把 button 背景重置为透明，这里补回 */
:deep(.el-button--danger:not(.is-link):not(.is-text):not(.is-plain)) {
  background-color: var(--el-button-bg-color);
}

:deep(.el-button--danger:not(.is-link):not(.is-text):not(.is-plain):hover) {
  background-color: var(--el-button-hover-bg-color);
  border-color: var(--el-button-hover-border-color);
}

:deep(.el-image-viewer__wrapper) {
  z-index: 9999999 !important;
}

/* 暗黑模式适配 */

/* Dialog 样式 */
:deep(.el-dialog) {
  border-radius: 1rem;
  overflow: hidden;
}

:deep(.el-dialog__header) {
  padding: 1.5rem;
  border-bottom: 1px solid rgba(var(--c-bg-input), 1);
}

:deep(.el-dialog__body) {
  padding: 1.5rem;
}

/* Drawer 样式 */
:deep(.el-drawer) {
  border-radius: 1rem 0 0 1rem;
}

:deep(.el-drawer__header) {
  padding: 1.5rem;
  margin-bottom: 0;
  border-bottom: 1px solid rgba(var(--c-bg-input), 1);
}

/* 图片预览 */
:deep(.el-image) {
  display: block;
}

/* 标签选择器 */
:deep(.el-select-dropdown__item) {
  border-radius: 0.5rem;
  margin: 0.125rem 0.5rem;
}

:deep(.el-select-dropdown__item.is-selected) {
  background: linear-gradient(135deg, rgba(var(--c-primary), 1), rgba(var(--c-primary-hover), 1));
  color: rgb(var(--c-text-on-primary));
}

/* 日期选择器 */
:deep(.el-date-editor) {
  width: 100%;
}

:deep(.el-date-editor .el-input__wrapper) {
  box-shadow: 0 0 0 1px rgba(var(--c-border), 1) inset;
}
</style>
