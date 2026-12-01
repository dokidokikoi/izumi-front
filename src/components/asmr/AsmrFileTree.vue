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
  activePath?: string | null
  depth?: number
  basePath?: string[]
}>(), {
  activePath: null,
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

function tileClass(node: AsmrFileEntity) {
  if (node.type === 'folder')
    return 'bg-amber-500/12 text-amber-500'
  if (node.type === 'image')
    return 'bg-pink-500/12 text-pink-500'
  if (isAudioType(node.type))
    return 'bg-primary/10 text-primary'
  if (node.type === 'video')
    return 'bg-violet-500/12 text-violet-500'
  if (node.type === 'subtitle')
    return 'bg-sky-500/12 text-sky-500'
  return 'bg-input text-muted'
}

function isActiveAudio(node: AsmrFileEntity) {
  return isAudioType(node.type) && props.activePath === relativePath(node)
}
</script>

<template>
  <div v-if="nodes?.length" class="text-left space-y-0.5">
    <div v-for="(node, index) in nodes" :key="`${depth}-${index}-${node.name}`">
      <!-- 文件夹 -->
      <button
        v-if="node.type === 'folder'"
        type="button"
        class="group w-full flex items-center gap-2 rounded-xl px-2 py-1.5 text-left transition hover:bg-page"
        @click="toggle(index)"
      >
        <span class="h-8 w-8 flex shrink-0 items-center justify-center rounded-lg" :class="tileClass(node)">
          <el-icon :size="16">
            <component :is="iconFor(node, index)" />
          </el-icon>
        </span>
        <span class="min-w-0 flex-1 break-all text-base text-main">{{ node.name }}</span>
        <span class="shrink-0 rounded-md bg-input px-1.5 py-0.5 text-[10px] text-muted font-medium">
          {{ node.children?.length ?? 0 }}
        </span>
        <el-icon class="shrink-0 text-faint transition-transform" :class="isOpen(index) ? 'rotate-90' : ''">
          <ArrowRight />
        </el-icon>
      </button>

      <!-- 音频文件：点击播放 -->
      <button
        v-else-if="isAudioType(node.type)"
        type="button"
        class="group w-full flex items-center gap-2 rounded-xl px-2 py-1.5 text-left transition"
        :class="isActiveAudio(node) ? 'bg-primary/8 ring-1 ring-primary/15' : 'hover:bg-page'"
        title="点击播放"
        @click="emit('play', relativePath(node))"
      >
        <span
          class="h-8 w-8 flex shrink-0 items-center justify-center rounded-lg transition"
          :class="isActiveAudio(node) ? 'bg-primary text-text shadow-md shadow-primary/20' : tileClass(node)"
        >
          <el-icon :size="16">
            <component :is="iconFor(node, index)" />
          </el-icon>
        </span>
        <span
          class="min-w-0 flex-1 break-all text-base"
          :class="isActiveAudio(node) ? 'text-primary font-medium' : 'text-main'"
        >
          {{ node.name }}
        </span>
        <el-icon
          class="shrink-0 text-faint transition"
          :class="isActiveAudio(node) ? 'text-primary opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100'"
        >
          <VideoPlay />
        </el-icon>
        <span class="shrink-0 rounded-md bg-input px-1.5 py-0.5 text-[10px] text-muted font-medium">
          {{ asmrFileTypeLabel(node.type) }}
        </span>
      </button>

      <!-- 其他文件：新标签页打开外链 -->
      <a
        v-else
        :href="externalUrl(node)"
        target="_blank"
        rel="noopener noreferrer"
        class="group w-full flex items-center gap-2 rounded-xl px-2 py-1.5 text-left transition hover:bg-page"
        :title="`在新标签页打开：${node.name}`"
      >
        <span class="h-8 w-8 flex shrink-0 items-center justify-center rounded-lg" :class="tileClass(node)">
          <el-icon :size="16">
            <component :is="iconFor(node, index)" />
          </el-icon>
        </span>
        <span class="min-w-0 flex-1 break-all text-base text-main transition-colors group-hover:text-primary">{{ node.name }}</span>
        <el-icon class="shrink-0 text-faint opacity-60 transition group-hover:text-primary group-hover:opacity-100">
          <Link />
        </el-icon>
        <span class="shrink-0 rounded-md bg-input px-1.5 py-0.5 text-[10px] text-muted font-medium">
          {{ asmrFileTypeLabel(node.type) }}
        </span>
      </a>

      <!-- 子节点 -->
      <div
        v-if="node.type === 'folder' && isOpen(index) && node.children?.length"
        class="ml-2 border-l border-base pl-1 sm:ml-4 sm:pl-2"
      >
        <AsmrFileTree
          :nodes="node.children"
          :work-id="workId"
          :active-path="activePath"
          :depth="depth + 1"
          :base-path="[...basePath, node.name]"
          @play="emit('play', $event)"
        />
      </div>
    </div>
  </div>
</template>
