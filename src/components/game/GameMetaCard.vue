<script setup lang="ts">
import type { Brand, Category, Game } from '~/types'
import { Close, FolderOpened, OfficeBuilding } from '@element-plus/icons-vue'

const props = defineProps<{
  game: Partial<Game>
  showEdit: boolean
  brands: Brand[]
  categories: Category[]
}>()

const emit = defineEmits<{
  (e: 'goto', path: string): void
}>()

const editGame = defineModel<Partial<Game>>('editGame', { required: true })

// 展示态读已保存数据，编辑态读 clone
const displayBrands = computed(() => (props.showEdit ? editGame.value.brands : props.game.brands) ?? [])
const displayCategory = computed(() => (props.showEdit ? editGame.value.category : props.game.category) ?? null)

function brandInitial(name?: string | null) {
  const trimmed = (name ?? '').trim()
  return trimmed ? [...trimmed][0].toUpperCase() : '?'
}

// --- 品牌(编辑态) ---
const createBrandID = ref(0)
watch(createBrandID, (newVal) => {
  if (!newVal)
    return
  if (!editGame.value.brands)
    editGame.value.brands = []
  if (!editGame.value.brands.some(b => b.id === newVal)) {
    const brand = props.brands.find(b => b.id === newVal)
    if (brand)
      editGame.value.brands.push(brand)
  }
  createBrandID.value = 0
})

function removeBrand(id: number) {
  editGame.value.brands = (editGame.value.brands ?? []).filter(b => b.id !== id)
}

// --- 分类(编辑态) ---
const createCategoryID = ref(0)
watch(createCategoryID, (newVal) => {
  if (!newVal || editGame.value.category?.id === newVal)
    return
  const category = props.categories.find(c => c.id === newVal)
  if (category)
    editGame.value.category = category
})
watch(
  () => editGame.value.category?.id,
  (id) => {
    const next = id ?? 0
    if (createCategoryID.value !== next)
      createCategoryID.value = next
  },
  { immediate: true },
)
</script>

<template>
  <div class="rounded-2xl bg-white/80 p-5 text-left shadow-sm backdrop-blur-sm dark:bg-gray-800/60">
    <div class="flex flex-col gap-5 md:flex-row md:items-start md:gap-8">
      <!-- 品牌 -->
      <section class="min-w-0 flex-1">
        <div class="mb-3 flex items-center gap-2.5">
          <div class="rounded-lg from-blue-500 to-indigo-500 bg-gradient-to-br p-1.5">
            <el-icon :size="15" class="text-white">
              <OfficeBuilding />
            </el-icon>
          </div>
          <h4 class="text-xs text-gray-400 font-bold tracking-wider uppercase dark:text-gray-500">
            品牌
          </h4>
        </div>

        <!-- 展示态 -->
        <div v-if="!showEdit" class="flex flex-wrap gap-2">
          <button
            v-for="brand in displayBrands"
            :key="brand.id"
            type="button"
            class="group max-w-full flex items-center gap-2 border border-blue-200/70 rounded-full bg-blue-50/70 py-1 pl-1 pr-3 transition-all dark:border-blue-800/60 hover:border-blue-300 dark:bg-blue-900/20 hover:bg-blue-100/80 focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:border-blue-700 dark:hover:bg-blue-900/40"
            :aria-label="`查看品牌 ${brand.name} 的游戏`"
            @click="emit('goto', `/games?brand=${brand.id}`)"
          >
            <span
              aria-hidden="true"
              class="h-7 w-7 flex shrink-0 items-center justify-center rounded-full from-blue-500 to-indigo-500 bg-gradient-to-br text-xs text-white font-bold shadow-sm"
            >
              {{ brandInitial(brand.name) }}
            </span>
            <span class="truncate text-xs text-gray-700 font-semibold transition-colors dark:text-gray-200 group-hover:text-blue-600 dark:group-hover:text-blue-400">
              {{ brand.name }}
            </span>
          </button>
          <span v-if="!displayBrands.length" class="text-xs text-gray-400 italic dark:text-gray-500">
            暂无品牌
          </span>
        </div>

        <!-- 编辑态 -->
        <div v-else class="flex flex-wrap items-center gap-2">
          <span
            v-for="brand in editGame.brands ?? []"
            :key="brand.id"
            class="max-w-full flex items-center gap-2 border border-blue-200/70 rounded-full bg-blue-50/70 py-1 pl-1 pr-2 dark:border-blue-800/60 dark:bg-blue-900/20"
          >
            <span
              aria-hidden="true"
              class="h-6 w-6 flex shrink-0 items-center justify-center rounded-full from-blue-500 to-indigo-500 bg-gradient-to-br text-[10px] text-white font-bold"
            >
              {{ brandInitial(brand.name) }}
            </span>
            <span class="truncate text-xs text-gray-700 font-semibold dark:text-gray-200">{{ brand.name }}</span>
            <button
              type="button"
              class="h-6 w-6 flex shrink-0 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-red-500 hover:text-white focus-visible:outline-2 focus-visible:outline-red-500"
              :aria-label="`移除品牌 ${brand.name}`"
              @click="removeBrand(brand.id)"
            >
              <el-icon :size="12">
                <Close />
              </el-icon>
            </button>
          </span>
          <el-select
            v-model="createBrandID"
            size="small"
            filterable
            :empty-values="[null, undefined, 0]"
            placeholder="添加品牌"
            aria-label="添加品牌"
            class="w-32"
          >
            <el-option
              v-for="brand in brands"
              :key="brand.id"
              :label="brand.name"
              :value="brand.id"
              :disabled="editGame.brands?.some(b => b.id === brand.id)"
            />
          </el-select>
        </div>
      </section>

      <div class="hidden w-px self-stretch bg-gray-200/70 md:block dark:bg-gray-700/60" />

      <!-- 分类 -->
      <section class="shrink-0 md:min-w-[180px]">
        <div class="mb-3 flex items-center gap-2.5">
          <div class="rounded-lg from-purple-500 to-fuchsia-500 bg-gradient-to-br p-1.5">
            <el-icon :size="15" class="text-white">
              <FolderOpened />
            </el-icon>
          </div>
          <h4 class="text-xs text-gray-400 font-bold tracking-wider uppercase dark:text-gray-500">
            分类
          </h4>
        </div>

        <!-- 展示态 -->
        <template v-if="!showEdit">
          <button
            v-if="displayCategory"
            type="button"
            class="group max-w-full inline-flex items-center gap-1.5 border border-purple-200 rounded-full bg-purple-50/80 px-3 py-1.5 text-xs text-purple-700 font-semibold transition-all dark:border-purple-800/60 hover:border-purple-300 dark:bg-purple-900/20 hover:bg-purple-100 dark:text-purple-300 focus-visible:outline-2 focus-visible:outline-purple-500 dark:hover:border-purple-700 dark:hover:bg-purple-900/40"
            :aria-label="`查看分类 ${displayCategory.name} 的游戏`"
            @click="emit('goto', `/games?category=${displayCategory.id}`)"
          >
            <el-icon :size="14">
              <FolderOpened />
            </el-icon>
            <span class="truncate">{{ displayCategory.name }}</span>
          </button>
          <span v-else class="inline-flex items-center gap-1.5 border border-gray-300 rounded-full border-dashed px-3 py-1.5 text-xs text-gray-400 dark:border-gray-600 dark:text-gray-500">
            <el-icon :size="14">
              <FolderOpened />
            </el-icon>
            未分类
          </span>
        </template>

        <!-- 编辑态 -->
        <el-select
          v-else
          v-model="createCategoryID"
          size="small"
          filterable
          :empty-values="[null, undefined, 0]"
          placeholder="选择分类"
          aria-label="选择分类"
          class="w-full md:w-44"
        >
          <el-option
            v-for="category in categories"
            :key="category.id"
            :label="category.name"
            :value="category.id"
          />
        </el-select>
      </section>
    </div>
  </div>
</template>
