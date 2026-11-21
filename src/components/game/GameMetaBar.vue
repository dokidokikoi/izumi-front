<script setup lang="ts">
import type { Game } from '~/types'
import { Clock, Connection } from '@element-plus/icons-vue'

defineProps<{
  game: Partial<Game>
  showEdit: boolean
}>()

const emit = defineEmits<{
  (e: 'goto', path: string): void
}>()

const editGame = defineModel<Partial<Game>>('editGame', { required: true })
</script>

<template>
  <!-- 紧凑信息横条 -->
  <div class="overflow-x-auto -mx-4 md:mx-0">
    <div class="no-scrollbar flex gap-2 px-4 md:px-0">
      <!-- 系列 -->
      <div v-if="game.series?.length" class="group flex shrink-0 items-center gap-2 rounded-lg bg-white/60 px-3 py-2 shadow-sm backdrop-blur-sm transition dark:bg-gray-800/40 hover:bg-white dark:hover:bg-gray-800">
        <el-icon :size="16" class="text-emerald-500">
          <Connection />
        </el-icon>
        <div v-if="!showEdit" class="flex items-center gap-1">
          <span class="text-xs text-gray-400 dark:text-gray-500">系列</span>
          <span
            v-for="s in game.series" :key="s.id"
            class="cursor-pointer text-xs text-emerald-600 font-medium dark:text-emerald-400 hover:underline"
            @click="emit('goto', `/games?series=${s.id}`)"
          >
            {{ s.name }}
          </span>
        </div>
      </div>

      <!-- 发售时间 -->
      <div class="group flex shrink-0 items-center gap-2 rounded-lg bg-white/60 px-3 py-2 shadow-sm backdrop-blur-sm transition dark:bg-gray-800/40 hover:bg-white dark:hover:bg-gray-800">
        <el-icon :size="16" class="text-amber-500">
          <Clock />
        </el-icon>
        <span class="text-xs text-gray-400 dark:text-gray-500">发售时间</span>
        <span v-if="!showEdit" class="text-xs text-gray-700 font-medium dark:text-gray-300">
          {{ game.issue_date?.slice(0, 10) || '-' }}
        </span>
        <el-date-picker v-else v-model="editGame.issue_date" type="date" size="small" class="w-32" />
      </div>
    </div>
  </div>
</template>
