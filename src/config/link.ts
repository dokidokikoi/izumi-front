// @unocss-include
import type { Component } from 'vue'
import {
  Document,
  Grid,
  Guide,
  Link,
  OfficeBuilding,
  VideoPlay,
} from '@element-plus/icons-vue'

// 后端 model.LinkType 的权威取值；插入顺序即展示顺序
export const linkTypeEnum: Record<string, string> = {
  source: '来源',
  official: '官网',
  info: '介绍',
  work_through: '攻略',
  mv: 'MV',
  other: '其他',
}

export const linkTypeOrder = [
  'source',
  'official',
  'info',
  'work_through',
  'mv',
  'other',
] as const

export type LinkTypeKey = (typeof linkTypeOrder)[number]

export const linkTypeVisual: Record<LinkTypeKey, { icon: Component, iconBg: string }> = {
  source: { icon: Link, iconBg: 'from-blue-500 to-indigo-500' },
  official: { icon: OfficeBuilding, iconBg: 'from-emerald-500 to-teal-500' },
  info: { icon: Document, iconBg: 'from-cyan-500 to-sky-500' },
  work_through: { icon: Guide, iconBg: 'from-amber-500 to-orange-500' },
  mv: { icon: VideoPlay, iconBg: 'from-rose-500 to-pink-500' },
  other: { icon: Grid, iconBg: 'from-slate-400 to-gray-500' },
}

// 后端 LinkTypeMap 定义了 video -> mv 但未应用，前端兜底
const linkTypeAliasMap: Record<string, LinkTypeKey> = {
  video: 'mv',
}

const linkTypeKeySet = new Set<string>(linkTypeOrder)

// 未知/空类型统一归入 other
export function normalizeLinkType(type?: string | null): LinkTypeKey {
  const raw = (type ?? '').trim().toLowerCase()
  const key = linkTypeAliasMap[raw] ?? raw
  return linkTypeKeySet.has(key) ? (key as LinkTypeKey) : 'other'
}
