<script setup lang="ts">
import type { Component } from 'vue'
import type { AsmrFileEntity } from '~/types'
import {
  ArrowRight,
  Document,
  Folder,
  FolderOpened,
  Headset,
  Link,
  Picture,
  Tickets,
  VideoCamera,
  VideoPlay,
} from '@element-plus/icons-vue'
import { ref } from 'vue'
import { asmrFileUrl } from '~/apis/asmr'
import { asmrFileTypeLabel, isAudioType } from '~/utils/asmr'

defineOptions({ name: 'AsmrFileTree' })

const props = withDefaults(defineProps<{
  nodes: AsmrFileEntity[] | null
  workId: number
  depth?: number
  basePath?: string[]
}>(), {
  depth: 0,
  basePath: () => [],
})

const emit = defineEmits<{
  (e: 'play', path: string): void
}>()

function relativePath(node: AsmrFileEntity) {
  return [...props.basePath, node.name].join('/')
}

function externalUrl(node: AsmrFileEntity) {
  return asmrFileUrl(props.workId, relativePath(node))
}

const open = ref<Record<number, boolean>>({})

function isOpen(index: number) {
  return open.value[index] ?? props.depth === 0
}

function toggle(index: number) {
  open.value[index] = !isOpen(index)
}

function iconFor(node: AsmrFileEntity, index: number): Component {
  if (node.type === 'folder')
    return isOpen(index) ? FolderOpened : Folder
  if (node.type === 'image')
    return Picture
  if (isAudioType(node.type))
    return Headset
  if (node.type === 'video')
    return VideoCamera
  if (node.type === 'subtitle')
    return Tickets
  return Document
}
</script>

<template>
  <div v-if="nodes?.length" class="text-left space-y-0.5">
    <div v-for="(node, index) in nodes" :key="`${depth}-${index}-${node.name}`">
      <!-- 文件夹 -->
      <button
        v-if="node.type === 'folder'"
        type="button"
        class="group w-full flex items-center gap-1.5 rounded px-1 py-1 text-left transition hover:bg-hover"
        @click="toggle(index)"
      >
        <el-icon class="shrink-0 text-amber-500">
          <component :is="iconFor(node, index)" />
        </el-icon>
        <span class="min-w-0 flex-1 break-all text-base text-main">{{ node.name }}</span>
        <span class="shrink-0 text-xs text-faint">{{ node.children?.length ?? 0 }}</span>
        <el-icon class="shrink-0 text-faint transition-transform" :class="isOpen(index) ? 'rotate-90' : ''">
          <ArrowRight />
        </el-icon>
      </button>

      <!-- 音频文件：点击播放 -->
      <button
        v-else-if="isAudioType(node.type)"
        type="button"
        class="group w-full flex items-start gap-1.5 rounded px-1 py-1 text-left transition hover:bg-hover"
        title="点击播放"
        @click="emit('play', relativePath(node))"
      >
        <el-icon class="mt-0.5 shrink-0 text-muted group-hover:text-primary">
          <component :is="iconFor(node, index)" />
        </el-icon>
        <span class="min-w-0 flex-1 break-all text-base text-main group-hover:text-primary">{{ node.name }}</span>
        <el-icon class="mt-0.5 shrink-0 text-faint opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
          <VideoPlay />
        </el-icon>
        <span class="shrink-0 text-xs text-faint">{{ asmrFileTypeLabel(node.type) }}</span>
      </button>

      <!-- 其他文件：新标签页打开外链 -->
      <a
        v-else
        :href="externalUrl(node)"
        target="_blank"
        rel="noopener noreferrer"
        class="group flex items-start gap-1.5 rounded px-1 py-1 text-left transition hover:bg-hover"
        :title="`在新标签页打开：${node.name}`"
      >
        <el-icon class="mt-0.5 shrink-0 text-muted group-hover:text-primary">
          <component :is="iconFor(node, index)" />
        </el-icon>
        <span class="min-w-0 flex-1 break-all text-base text-main group-hover:text-primary">{{ node.name }}</span>
        <el-icon class="mt-0.5 shrink-0 text-faint opacity-60 transition group-hover:opacity-100">
          <Link />
        </el-icon>
        <span class="shrink-0 text-xs text-faint">{{ asmrFileTypeLabel(node.type) }}</span>
      </a>

      <!-- 子节点 -->
      <div
        v-if="node.type === 'folder' && isOpen(index) && node.children?.length"
        class="ml-2 border-l border-base pl-1 sm:ml-4 sm:pl-2"
      >
        <AsmrFileTree
          :nodes="node.children"
          :work-id="workId"
          :depth="depth + 1"
          :base-path="[...basePath, node.name]"
          @play="emit('play', $event)"
        />
      </div>
    </div>
  </div>
</template>
