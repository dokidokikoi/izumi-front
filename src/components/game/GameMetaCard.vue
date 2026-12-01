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
  <div class="rounded-2xl bg-card/80 p-5 text-left shadow-sm backdrop-blur-sm">
    <div class="flex flex-col gap-5 md:flex-row md:items-start md:gap-8">
      <!-- 品牌 -->
      <section class="min-w-0 flex-1">
        <div class="mb-3 flex items-center gap-2.5">
          <div class="rounded-lg from-primary to-hover bg-gradient-to-br p-1.5">
            <el-icon :size="15" class="text-text">
              <OfficeBuilding />
            </el-icon>
          </div>
          <h4 class="text-xs text-main font-bold tracking-wider uppercase">
            品牌
          </h4>
        </div>

        <!-- 展示态 -->
        <div v-if="!showEdit" class="flex flex-wrap gap-2">
          <button
            v-for="brand in displayBrands"
            :key="brand.id"
            type="button"
            class="group max-w-full flex items-center gap-2 border border-primary/30 rounded-full bg-primary/8 py-1 pl-1 pr-3 transition-all hover:border-primary/30 hover:bg-primary/8 focus-visible:outline-2 focus-visible:outline-primary"
            :aria-label="`查看品牌 ${brand.name} 的游戏`"
            @click="emit('goto', `/games?brand=${brand.id}`)"
          >
            <span
              aria-hidden="true"
              class="h-7 w-7 flex shrink-0 items-center justify-center rounded-full from-primary to-hover bg-gradient-to-br text-xs text-text font-bold shadow-sm"
            >
              {{ brandInitial(brand.name) }}
            </span>
            <span class="truncate text-xs text-main font-semibold transition-colors group-hover:text-primary">
              {{ brand.name }}
            </span>
          </button>
          <span v-if="!displayBrands.length" class="text-xs text-muted italic">
            暂无品牌
          </span>
        </div>

        <!-- 编辑态 -->
        <div v-else class="flex flex-wrap items-center gap-2">
          <span
            v-for="brand in editGame.brands ?? []"
            :key="brand.id"
            class="max-w-full flex items-center gap-2 border border-primary/30 rounded-full bg-primary/8 py-1 pl-1 pr-2"
          >
            <span
              aria-hidden="true"
              class="h-6 w-6 flex shrink-0 items-center justify-center rounded-full from-primary to-hover bg-gradient-to-br text-[10px] text-text font-bold"
            >
              {{ brandInitial(brand.name) }}
            </span>
            <span class="truncate text-xs text-main font-semibold">{{ brand.name }}</span>
            <button
              type="button"
              class="h-6 w-6 flex shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-error hover:text-text focus-visible:outline-2 focus-visible:outline-error"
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

      <div class="hidden w-px self-stretch bg-input md:block" />

      <!-- 分类 -->
      <section class="shrink-0 md:min-w-[180px]">
        <div class="mb-3 flex items-center gap-2.5">
          <div class="rounded-lg from-primary to-hover bg-gradient-to-br p-1.5">
            <el-icon :size="15" class="text-text">
              <FolderOpened />
            </el-icon>
          </div>
          <h4 class="text-xs text-main font-bold tracking-wider uppercase">
            分类
          </h4>
        </div>

        <!-- 展示态 -->
        <template v-if="!showEdit">
          <button
            v-if="displayCategory"
            type="button"
            class="group max-w-full inline-flex items-center gap-1.5 border border-primary/30 rounded-full bg-primary/10 px-3 py-1.5 text-xs text-primary font-semibold transition-all hover:border-primary/30 hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary"
            :aria-label="`查看分类 ${displayCategory.name} 的游戏`"
            @click="emit('goto', `/games?category=${displayCategory.id}`)"
          >
            <el-icon :size="14">
              <FolderOpened />
            </el-icon>
            <span class="truncate">{{ displayCategory.name }}</span>
          </button>
          <span v-else class="inline-flex items-center gap-1.5 border border-base rounded-full border-dashed px-3 py-1.5 text-xs text-muted">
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
