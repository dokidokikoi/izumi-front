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
      <div v-if="game.series?.length" class="group flex shrink-0 items-center gap-2 rounded-lg bg-card/60 px-3 py-2 shadow-sm backdrop-blur-sm transition hover:bg-card">
        <el-icon :size="16" class="text-success">
          <Connection />
        </el-icon>
        <div v-if="!showEdit" class="flex items-center gap-1">
          <span class="text-xs text-muted">系列</span>
          <span
            v-for="s in game.series" :key="s.id"
            class="cursor-pointer text-xs text-success font-medium hover:underline"
            @click="emit('goto', `/games?series=${s.id}`)"
          >
            {{ s.name }}
          </span>
        </div>
      </div>

      <!-- 发售时间 -->
      <div class="group flex shrink-0 items-center gap-2 rounded-lg bg-card/60 px-3 py-2 shadow-sm backdrop-blur-sm transition hover:bg-card">
        <el-icon :size="16" class="text-warning">
          <Clock />
        </el-icon>
        <span class="text-xs text-muted">发售时间</span>
        <span v-if="!showEdit" class="text-xs text-main font-medium">
          {{ game.issue_date?.slice(0, 10) || '-' }}
        </span>
        <el-date-picker v-else v-model="editGame.issue_date" type="date" size="small" class="w-32" />
      </div>
    </div>
  </div>
</template>
