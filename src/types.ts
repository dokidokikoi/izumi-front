import type { ViteSSGContext } from 'vite-ssg'

export type UserModule = (ctx: ViteSSGContext) => void

// 游戏标签
export interface Tag {
  id: number
  ns: string
  key: string
  name: string
  intro: string
  created_at: string
  updated_at: string
}

// 游戏类型
export interface Category {
  id: number
  name: string
  created_at: string
  updated_at: string
}

// 游戏系列
export interface Series {
  id: number
  name: string
  created_at: string
  updated_at: string
  games: number
}

// 游戏厂商（ASMR 场景还会返回 rel_ids / link）
export interface Brand {
  id: number
  name: string
  created_at: string
  updated_at: string
  rel_ids?: string[] | null
  link?: Link[] | null
}

// 游戏参与人员
export interface Staff {
  id: number
  name: string
  alias: string[]
  cover: string
  images: string[]
  tags: Tag[]
  summary: string
  gender: string
  relation: string[]
  created_at: string | null
  updated_at: string | null
}

// 游戏角色
export interface PersonalInfo {
  blood_type: string
  height: number
  weight: number
  bust: number
  waist: number
  hip: number
  cup: string
  age: number
  birth_year: number
  birthday: number[]
}
export interface Character {
  id: number
  name: string
  alias: string[]
  cover: string
  images: string[]
  tags: Tag[]
  summary: string
  gender: string
  relation: string
  cv: Staff | null
  games: Game[]
  weight: number
  personal_info: Partial<PersonalInfo>
  created_at: string
  updated_at: string
}

// 游戏链接
export interface Link {
  name: string
  url: string
  type: string
}

// 游戏
export interface Game {
  id: number
  jan_code: string
  code: string
  name: string
  alias: string[]
  cover: string
  images: string[]
  category: Category | null
  series: Series[]
  brands: Brand[] | null
  price: string
  issue_date: string // ISO 时间字符串，例如 "2025-08-25T12:34:56Z"
  story: string
  platform: string
  tags: Tag[]
  characters: Character[]
  links: Link[]
  other_info: string
  staff: Staff[]
  created_at: string // ISO 时间字符串
}

export interface GameInstance {
  id: number
  game_id: number
  version: string
  path: string
  size: string
  language: string[]
  platform: string[]
  comment: string
  created_at: string
}

// 游戏列表响应
export interface GameListResponse {
  list: Game[]
  total: number
}

// Dashboard 面板统计信息
export interface PanelStats {
  games: number
  local_games: number
  tags: number
  used_tags: number
  comics: number
  scraped_comics: number
  comic_libraries: number
  comic_tags: number
  asmr: number
  asmr_works: number
  asmr_local_works: number
  asmr_tags: number
  books?: number
  book_queues?: number
  book_reading?: number
  book_finished?: number
}

export interface Policy {
  key: string
  policy: string
}

//
export interface GameListReq {
  keyword: string
  tags: number[]
  series: number
  category: number
  staff: number
  character: number
  brand: number

  page: number
  page_size: number
  order_by: string
}

//
export interface CreateGameRequest {
  game: Partial<Game>
  game_ins: Partial<GameInstance>
}

//
export interface ScraperSearchReq {
  name: string
  keyword: string
  page: number
  request_id: string
}

//
export interface ScraperGetRespItem {
  name: string
  cover: string
  scraper_name: string
  summary: string
  url: string
}

//
export interface ScraperDetailReqObj {
  name: string
  url: string
}
export interface ScraperDetailReq {
  request_id: string
  objs: ScraperDetailReqObj[]
}
export interface ScraperAutoReq {
  objs: ScraperDetailReqObj[]
  path: string
  version: string
  name: string
}

//
export interface CharacterSearchReq {
  keyword: string
  tags: number[]
  created_at_range: string[]
  gender: string
  cv: number[]
  full_text: string

  page: number
  page_size: number
  order_by: string
}

//
export interface PersonSearchReq {
  keyword: string
  tags: number[]
  created_at_range: string[]
  gender: string
  full_text: string

  page: number
  page_size: number
  order_by: string
}

//
export interface PathInfo {
  path: string
  is_dir: boolean
  child: PathInfo[]
  is_scraped: boolean
}

//
export interface UpdatePolicyReq {
  key: string
  policy: string
}

// types.ts
export type TaskType =
  | 'download'
  | 'load'
  | 'scrap'
  | 'detect_scrap'
  | 'asmr_load'
  | 'comic_load'
  | 'comic_scrap'
  | 'book_load'
  | ''
export type TaskStatus = 'canceled' | 'running' | 'done' | 'failed' | ''

export interface Task {
  id: string
  type: TaskType
  state: TaskStatus
  param: {
    name?: string
    path?: string
    comic_id?: number
    amount?: number
  }
  result?: string
  created_at: string
  updated_at: string

  progress: number
}

export interface ListTaskReq {
  type?: TaskType
  status?: TaskStatus
  page?: number
  page_size?: number
}

export interface TaskListResponse {
  list: Task[]
  total: number
}

// --- 漫画 ---

// 一个压缩包（ZIP/CBZ）对应一条漫画记录
export interface Comic {
  id: number
  uuid: string
  rel_ids: string[] | null
  path: string
  library_path: string
  file_name: string
  format: string
  size: number
  page_count: number
  mod_time: string
  name: string
  alias: string[] | null
  cover: string
  type: string
  language: string
  series: string
  issue_date: string
  story: string
  uploader: string
  rating: number
  favorites: number
  tags: Tag[] | null
  links: Link[] | null
  other_info: string
  scraped: boolean
  scraped_at: string | null
  last_read_page: number
  last_read_at: string | null
  created_at: string
  updated_at: string
}

export interface ComicListReq {
  keyword: string
  tags: number[]
  type: string
  language: string
  library?: string
  issue_date_range: string[]
  created_at_range: string[]
  full_text: boolean
  scraped: boolean | null
  page: number
  page_size: number
  order_by: string
}

export interface ComicListResponse {
  list: Comic[]
  total: number
}

// 漫画库大分类：一个 manga_library 根目录即一个分类
export interface ComicLibrary {
  path: string
  name: string
  comic_count: number
  cover_ids: number[]
}

export interface ComicLibrariesResponse {
  list: ComicLibrary[]
}

export interface ComicUpdateReq {
  name?: string
  alias?: string[]
  type?: string
  language?: string
  series?: string
  issue_date?: string
  story?: string
  uploader?: string
  rating?: number
  favorites?: number
  tags?: Partial<Tag>[]
  links?: Link[]
}

// 漫画详情刮削结果：ComicVo + 来源名
export interface ComicScraperItem extends Comic {
  scraper_name: string
}

export interface ComicScraperMergeReq {
  path?: string
  comic_id?: number
  request_id?: string
  objs: ScraperDetailReqObj[]
}

// 阅读页信息（index 从 0 开始，与压缩包内阅读顺序一致）
export interface ComicPageInfo {
  index: number
  name: string
  size: number
  content_type: string
  url: string
}

export interface ComicPagesResponse {
  comic_id: number
  page_count: number
  last_read_page: number
  last_read_at: string | null
  pages: ComicPageInfo[]
}

// --- ASMR ---

// ASMR 文件树节点（children 为 null 表示文件）
export interface AsmrFileEntity {
  name: string
  // 后端取值：folder | image | aduio（后端拼写错误） | video | subtitle | ''
  type: string
  children?: AsmrFileEntity[] | null
}

// ASMR 语言版本（一个 ASMR 下可有多个 work）
export interface AsmrWork {
  id: number
  rel_ids: string[] | null
  title: string
  description: string
  // 注意：后端 JSON 键为大写 Language，取值 ja / zh-cn / zh-tw 等
  Language: string
  release_date: string
  sale_cnt: number
  links: Link[] | null
  path: string
  work_tree: AsmrFileEntity[] | null
  asmr_id: number
  created_at: string
  updated_at: string
}

// ASMR 参与人员（relation: unknown | painter | writer | cv | music）
export interface AsmrStaffVo {
  id: number
  name: string
  relation: string[] | null
}

export interface Asmr {
  id: number
  cover: string
  price: number
  currency: string
  rate: number
  rate_cnt: number
  duration: number
  age_category: string
  // 后端恒为 0，请使用 brand.id
  brand_id: number
  brand: Brand | null
  // 搜索接口当前返回 null，详情接口返回数组
  works: AsmrWork[] | null
  staff: AsmrStaffVo[] | null
  tags: Tag[] | null
}

export interface AsmrListReq {
  keyword: string
  full_text: boolean
  tags: number[]
  staff: string
  page: number
  page_size: number
  order_by: string
}

export interface AsmrListResponse {
  list: Asmr[]
  total: number
}

// 系统策略（/policy 的 system 字段解析后）
export interface SystemPolicy {
  game_library?: string[]
  asmr_library?: string[]
  manga_library?: string[]
  book_library?: string[]
  scrap_name_exts?: string[]
  [key: string]: unknown
}

// GET /library 响应
export interface LibraryListData {
  list: PathInfo[] | null
  total: number
}

// --- 书籍 ---

export interface Book {
  id: number
  uuid: string
  path: string
  library_path: string
  file_name: string
  format: string
  size: number
  page_count: number
  mod_time: string
  title: string
  author: string
  alias: string[] | null
  publisher: string
  language: string
  isbn: string
  description: string
  cover: string
  // 阅读进度百分比 0-100
  progress: number
  // 格式相关的精确定位（EPUB CFI / PDF 页码 / TXT 滚动百分比）
  location: string
  last_read_at: string | null
  created_at: string
  updated_at: string
}

export type BookReadingState = '' | 'unread' | 'reading' | 'finished'

export interface BookListReq {
  keyword: string
  format: string
  library?: string
  queue_id?: number
  reading_state: BookReadingState
  full_text?: boolean
  page: number
  page_size: number
  order_by: string
}

export interface BookListResponse {
  list: Book[]
  total: number
}

export interface BookLibrary {
  path: string
  name: string
  book_count: number
  cover_ids: number[]
}

export interface BookLibrariesResponse {
  list: BookLibrary[]
}

export interface BookUpdateReq {
  title?: string
  author?: string
  alias?: string[]
  publisher?: string
  language?: string
  isbn?: string
  description?: string
}

export interface BookProgressReq {
  progress?: number
  location?: string
}

export interface BookScanResult {
  total: number
  created: number
  updated: number
  skipped: number
  failed: number
  errors?: string[]
  ignored?: string[]
}

export interface BookQueue {
  id: number
  name: string
  description: string
  is_default: boolean
  sort: number
  item_count: number
  created_at: string
  updated_at: string
}

export interface BookQueueItem {
  id: number
  queue_id: number
  book_id: number
  sort: number
  book: Book
  created_at: string
}

export interface BookQueueDetail {
  queue: BookQueue
  items: BookQueueItem[]
}

export interface BookQueuesResponse {
  list: BookQueue[]
}

export interface BookQueueReq {
  name: string
  description?: string
}

// --- 游戏重新刮削 ---

export interface ScraperTarget {
  name: string
  url: string
}

export interface GameRescrapeReq {
  game_id: number
  objs?: ScraperTarget[]
  links?: Link[]
}
