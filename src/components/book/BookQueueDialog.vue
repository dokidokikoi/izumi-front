<script setup lang="ts">
import { ElMessage } from 'element-plus'
import { reactive, watch } from 'vue'

const props = withDefaults(defineProps<{
  modelValue: boolean
  title?: string
  initialName?: string
  initialDescription?: string
  loading?: boolean
}>(), {
  title: '新建阅读队列',
  initialName: '',
  initialDescription: '',
  loading: false,
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'submit', data: { name: string, description: string }): void
}>()

const form = reactive({
  name: '',
  description: '',
})

watch(() => props.modelValue, (open) => {
  if (open) {
    form.name = props.initialName ?? ''
    form.description = props.initialDescription ?? ''
  }
})

function close() {
  emit('update:modelValue', false)
}

function submit() {
  const name = form.name.trim()
  if (!name) {
    ElMessage.warning('请输入队列名称')
    return
  }
  emit('submit', { name, description: form.description.trim() })
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    :title="title"
    width="min(92vw, 460px)"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="space-y-4">
      <div>
        <label class="mb-1.5 block text-sm text-muted">
          队列名称
        </label>
        <el-input
          v-model="form.name"
          maxlength="64"
          show-word-limit
          placeholder="例如：待阅读、本周书单、专业书籍"
          @keyup.enter="submit"
        />
      </div>
      <div>
        <label class="mb-1.5 block text-sm text-muted">
          简介（可选）
        </label>
        <el-input
          v-model="form.description"
          type="textarea"
          :rows="2"
          maxlength="200"
          show-word-limit
          placeholder="给这个队列加一点说明"
        />
      </div>
    </div>
    <template #footer>
      <div class="flex items-center justify-end gap-2">
        <el-button @click="close">
          取消
        </el-button>
        <el-button type="primary" :loading="loading" @click="submit">
          保存
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>
