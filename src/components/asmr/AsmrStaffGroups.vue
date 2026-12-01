<script setup lang="ts">
import type { AsmrStaffVo } from '~/types'
import { User } from '@element-plus/icons-vue'
import { computed } from 'vue'
import { groupStaff } from '~/utils/asmr'

const props = defineProps<{
  staff: AsmrStaffVo[] | null | undefined
}>()

const emit = defineEmits<{
  (e: 'select', name: string): void
}>()

const groups = computed(() => groupStaff(props.staff))

function initial(name: string) {
  return name.trim().charAt(0) || '?'
}

function dotClass(key: string) {
  const map: Record<string, string> = {
    writer: 'bg-sky-500',
    painter: 'bg-pink-500',
    cv: 'bg-primary',
    music: 'bg-violet-500',
  }
  return map[key] ?? 'bg-slate-400'
}

function avatarClass(key: string) {
  const map: Record<string, string> = {
    writer: 'from-sky-500 to-cyan-500',
    painter: 'from-pink-500 to-rose-500',
    cv: 'from-primary to-hover',
    music: 'from-violet-500 to-purple-500',
  }
  return map[key] ?? 'from-slate-400 to-gray-500'
}
</script>

<template>
  <div v-if="!groups.length" class="flex items-center gap-2 rounded-xl bg-page/60 px-3 py-3 text-sm text-muted">
    <el-icon :size="16" class="text-faint">
      <User />
    </el-icon>
    暂无参与人员信息
  </div>

  <div v-else class="space-y-3">
    <div v-for="group in groups" :key="group.key">
      <div class="mb-1.5 flex items-center gap-2">
        <span class="h-1.5 w-1.5 rounded-full" :class="dotClass(group.key)" />
        <span class="text-[10px] text-muted font-semibold tracking-widest uppercase">{{ group.label }}</span>
        <span class="text-[10px] text-muted">· {{ group.names.length }}</span>
      </div>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="name in group.names"
          :key="name"
          type="button"
          class="group flex items-center gap-1.5 border border-base rounded-full bg-page/60 py-1 pl-1 pr-2.5 transition hover:border-primary/40 hover:bg-primary/5"
          @click="emit('select', name)"
        >
          <span
            class="h-6 w-6 flex items-center justify-center rounded-full bg-gradient-to-br text-[10px] text-white font-bold shadow-sm"
            :class="avatarClass(group.key)"
          >
            {{ initial(name) }}
          </span>
          <span class="text-xs text-main transition-colors group-hover:text-primary">{{ name }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
