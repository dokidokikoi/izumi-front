<script setup lang="ts">
import type { Character, Game } from '~/types'
import { Camera } from '@element-plus/icons-vue'
import { genderEnum, roleEnum, workEnum } from '~/config/enum'
import { imageUrl } from '~/utils/image'

// type 为 character 时编辑角色,否则编辑参与成员;两者表单几乎一致,仅 CV/分工字段不同
const props = withDefaults(defineProps<{
  editGame: Partial<Game>
  index: number
  originalCover?: string
  type?: 'character' | 'staff'
}>(), {
  originalCover: '',
  type: 'character',
})

const model = defineModel<boolean>({ required: true })

const showAddAlias = ref(false)
const createAlias = ref('')

function getUploadUrl() {
  const prefix = import.meta.env.VITE_API_BASE || window.location.origin.concat('/api')
  return prefix.concat('/file/upload')
}

const entity = computed(() =>
  props.type === 'character'
    ? props.editGame.characters?.[props.index]
    : props.editGame.staff?.[props.index],
)

function removeAlias(alias: string) {
  if (!entity.value?.alias)
    return
  entity.value.alias = entity.value.alias.filter(a => a !== alias)
}

function appendAlias(alias: string) {
  if (!entity.value)
    return
  if (!entity.value.alias)
    entity.value.alias = []
  entity.value.alias.push(alias)
  createAlias.value = ''
  showAddAlias.value = false
}

function handleImageUploadSuccess(res: any) {
  if (!entity.value)
    return
  if (!entity.value.images)
    entity.value.images = []
  entity.value.images.push(res.data.path)
}

function rmImage(image: string) {
  if (entity.value?.images)
    entity.value.images = entity.value.images.filter(t => t !== image)
}
</script>

<template>
  <el-drawer
    v-model="model"
    :title="type === 'character' ? '角色编辑' : '参与成员编辑'"
    direction="rtl"
    size="min(480px, 100%)"
  >
    <div v-if="entity" class="space-y-4">
      <div class="flex flex-col gap-4 sm:flex-row">
        <!-- 封面 -->
        <div class="group relative h-40 w-full shrink-0 overflow-hidden rounded-xl sm:h-48 sm:w-40">
          <img
            :src="imageUrl(entity.cover)"
            alt="头像"
            fit="cover"
            class="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          >
          <div class="absolute inset-0 hover:bg-black/60">
            <Upload
              class="absolute inset-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
              :action="getUploadUrl()"
              @success="(data: any) => { if (entity) entity.cover = data.data.path }"
            >
              <template #content>
                <div class="flex flex-col items-center">
                  <el-icon :size="30" color="#fff">
                    <Camera />
                  </el-icon>
                  <span class="mt-1 text-sm text-white font-bold">更换封面</span>
                  <button
                    type="button"
                    class="mt-2 h-8 w-8 flex items-center justify-center rounded-full bg-black/40 text-white transition hover:bg-red-500"
                    aria-label="恢复原封面"
                    @click.stop="entity.cover = originalCover"
                  >
                    <div i="carbon-trash-can" class="h-4 w-4" />
                  </button>
                </div>
              </template>
            </Upload>
          </div>
        </div>

        <!-- 基本信息 -->
        <div class="min-w-0 flex-1 space-y-2">
          <el-input v-model="entity.name" :placeholder="type === 'character' ? '角色名' : '成员名'" />

          <div v-if="type === 'character'" class="flex flex-wrap items-center gap-1">
            <span
              v-for="alias in entity.alias"
              :key="alias"
              class="flex items-center gap-1 border rounded bg-gray-50 px-2 py-0.5 text-sm dark:bg-gray-600"
            >
              {{ alias }}
              <button
                class="h-6 w-6 flex items-center justify-center rounded-full transition hover:bg-gray-200 dark:hover:bg-gray-500"
                aria-label="删除别名"
                @click="removeAlias(alias)"
              >
                <div i="carbon-close" class="h-3.5 w-3.5" />
              </button>
            </span>
            <el-input
              v-if="showAddAlias"
              v-model="createAlias"
              class="min-w-24 flex-1"
              placeholder="输入角色别名"
              size="small"
              @keyup.enter="appendAlias(createAlias)"
            />
            <button
              v-else
              class="h-7 w-7 flex items-center justify-center rounded-full bg-green-500 text-white"
              aria-label="添加别名"
              @click="showAddAlias = true"
            >
              <div i="carbon-add-large" class="h-4 w-4" />
            </button>
          </div>

          <el-select
            v-if="type === 'character'"
            v-model="(entity as Character).cv!.id"
            placeholder="CV"
            :empty-values="[null, undefined, 0]"
            class="w-full"
          >
            <template v-for="s in editGame.staff" :key="s.id">
              <el-option
                v-if="s.id !== 0 && s.relation.find(r => r === 'cv')"
                :label="s.name"
                :value="s.id"
              />
            </template>
          </el-select>

          <div class="flex flex-wrap gap-2">
            <el-select v-model="entity.gender" placeholder="性别" class="w-full sm:w-30">
              <el-option
                v-for="(v, k) in genderEnum" :key="k"
                :label="v"
                :value="k"
              />
            </el-select>
            <el-select v-if="type === 'character'" v-model="entity.relation" placeholder="角色" class="w-full sm:w-30">
              <el-option
                v-for="(v, k) in roleEnum" :key="k"
                :label="v"
                :value="k"
              />
            </el-select>
            <el-select v-else v-model="entity.relation" multiple placeholder="分工" class="min-w-0 flex-1">
              <el-option
                v-for="(v, k) in workEnum" :key="k"
                :label="v"
                :value="k"
              />
            </el-select>
          </div>
        </div>
      </div>

      <el-input
        v-model="entity.summary"
        type="textarea"
        autosize
        :placeholder="type === 'character' ? '角色描述' : '成员描述'"
      />

      <!-- 图集 -->
      <div class="flex flex-wrap gap-2">
        <Upload
          :action="getUploadUrl()"
          class="h-24 w-20 bg-gray-50 sm:h-40 sm:w-34 dark:bg-gray-800/50"
          @success="handleImageUploadSuccess"
        />
        <div
          v-for="(image, idx) in entity.images"
          :key="image"
          class="group relative h-24 w-20 sm:h-40 sm:w-34"
        >
          <div class="relative h-full w-full overflow-hidden rounded">
            <el-image
              fit="cover"
              :src="imageUrl(image)"
              class="h-full w-full"
              hide-on-click-modal
              :preview-src-list="entity.images?.map((img) => imageUrl(img))"
              :initial-index="idx"
              alt=""
            />
            <!-- 当前封面标记 -->
            <span
              v-if="entity.cover === image"
              class="pointer-events-none absolute left-1 top-1 z-10 rounded-full bg-blue-500/90 px-2 py-0.5 text-xs text-white shadow"
            >
              封面
            </span>
            <!-- 从图片中选择封面 -->
            <button
              v-else
              class="absolute inset-x-0 bottom-0 z-10 flex translate-y-0 items-center justify-center gap-1 bg-black/60 py-1.5 text-xs text-white transition-all duration-200 sm:translate-y-full hover:bg-blue-500/90 sm:group-hover:translate-y-0"
              @click.stop="entity.cover = image"
            >
              <el-icon :size="14">
                <Camera />
              </el-icon>
              设为封面
            </button>
          </div>
          <button
            class="absolute right-1 top-1 z-20 h-7 w-7 flex items-center justify-center rounded-full bg-red-500 text-white shadow"
            aria-label="删除图片"
            @click.stop="rmImage(image)"
          >
            <div i="carbon-subtract-large" class="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  </el-drawer>
</template>
