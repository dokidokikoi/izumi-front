<script setup lang="ts">
import type { AsmrStaffVo } from '~/types'
import { computed } from 'vue'
import { groupStaff } from '~/utils/asmr'

const props = defineProps<{
  staff: AsmrStaffVo[] | null | undefined
}>()

const emit = defineEmits<{
  (e: 'select', name: string): void
}>()

const groups = computed(() => groupStaff(props.staff))
</script>

<template>
  <div v-if="!groups.length" class="text-sm text-muted">
    暂无参与人员信息
  </div>
  <div v-else class="space-y-2">
    <div
      v-for="group in groups"
      :key="group.key"
      class="flex flex-wrap items-baseline gap-2"
    >
      <span class="w-10 shrink-0 text-xs text-faint">{{ group.label }}</span>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="name in group.names"
          :key="name"
          type="button"
          class="rounded-full bg-input px-2.5 py-1 text-xs text-main transition hover:text-primary"
          @click="emit('select', name)"
        >
          {{ name }}
        </button>
      </div>
    </div>
  </div>
</template>
