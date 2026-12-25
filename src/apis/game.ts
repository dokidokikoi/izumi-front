import type {
  Character,
  CharacterSearchReq,
  CreateGameRequest,
  Game,
  GameInstance,
  GameListReq,
  GameListResponse,
  GameRescrapeReq,
  ListTaskReq,
  PanelStats,
  PersonSearchReq,
  ScraperAutoReq,
  ScraperDetailReq,
  ScraperSearchReq,
  Staff,
  Tag,
  TaskListResponse,
  UpdatePolicyReq,
} from '~/types'
import request from '~/utils/request'

export const gameApi = {
  // 获取游戏列表
  search(data: Partial<GameListReq>) {
    return request.post<GameListResponse>('/game/search', data)
  },
  // 新建游戏
  create(data: Partial<CreateGameRequest>) {
    return request.put('/game', data)
  },
  // 更新游戏
  update(data: Partial<Game>) {
    return request.patch<Game>(`/game`, data)
  },
  get(id: number) {
    return request.get<Game>(`/game?id=${id}`)
  },
  getIns(id: number) {
    return request.get(`/game/ins?id=${id}`)
  },
  download(id: number) {
    return request.post(`/game/download`, { game_id: id })
  },
  downloadAll() {
    return request.post(`/game/download/all`)
  },
  // 扫描全部游戏库并导入游戏信息（后台任务，扫描大库可能较慢）
  loadAll() {
    return request.post(`/game/load/all`, undefined, { timeout: 120000 })
  },
  createGameIns(data: Partial<GameInstance>) {
    return request.post('/game/ins', data)
  },
  updateGameIns(data: Partial<GameInstance>) {
    return request.patch(`/game/ins`, data)
  },
  panel() {
    return request.get<PanelStats>('/game/panel')
  },
  // 使用相关链接或指定来源重新刮削并更新当前游戏
  rescrape(data: GameRescrapeReq) {
    return request.post<Game>('/game/rescrape', data, { timeout: 180000 })
  },
}

export const scrapApi = {
  search(data: Partial<ScraperSearchReq>) {
    return request.post<string>('/scraper', data)
  },
  scrap(data: ScraperDetailReq | undefined) {
    return request.post('/scraper/scrape', data)
  },
  get(rid: string) {
    return request.get(`/scraper`, { params: { request_id: rid } })
  },
  auto(data: ScraperAutoReq) {
    return request.post('/scraper/auto', data)
  },
}

export const fileApi = {
  get(name: string) {
    return request.get(`/file/${name}`)
  },
}

export const categoryApi = {
  create(name: string) {
    return request.post('/categories', { name })
  },
  list() {
    return request.get('/categories')
  },
  delete(ids: string[]) {
    return request.delete(`/categories`, { ids })
  },
  update(id: number, name: string) {
    return request.patch(`/categories`, { id, name })
  },
}

export const seriesApi = {
  create(name: string) {
    return request.post('/series', { name })
  },
  list(page: number = 0, page_size: number = 0) {
    return request.get(`/series?page=${page}&page_size=${page_size}`)
  },
  delete(ids: string[]) {
    return request.delete(`/series`, { ids })
  },
  update(id: number, name: string) {
    return request.patch(`/series`, { id, name })
  },
}

export const brandApi = {
  create(name: string) {
    return request.post('/brand', { name })
  },
  list() {
    return request.get('/brand')
  },
  delete(ids: string[]) {
    return request.delete(`/brand`, { ids })
  },
  update(id: number, name: string) {
    return request.patch(`/brand`, { id, name })
  },
}

export const tagApi = {
  create(name: string) {
    return request.post('/tags', { name })
  },
  list(ns = '', key = '', page = 1, page_size = 1000) {
    return request.get(`/tags?ns=${ns}&key=${key}&page=${page}&page_size=${page_size}`)
  },
  listByMedia(mediaType: 'game' | 'asmr' | 'comic') {
    return request.get<{ list: Tag[], total: number }>(
      `/tags?media_type=${mediaType}&page=1&page_size=1000`,
    )
  },
  delete(ids: string[]) {
    return request.delete(`/tags`, { ids })
  },
  update(data: Partial<Tag>) {
    return request.patch(`/tags`, data)
  },
  sync() {
    // 后端会从 GitHub 拉取标签库，耗时可能超过默认 10s
    return request.post<{ created: number, updated: number, total: number }>(
      `/tags/ehtag/sync`,
      undefined,
      { timeout: 120000 },
    )
  },
  getDecided() {
    return request.get(`/tags/decided`)
  },
  getETag(ns: string, keyword: string) {
    return request.get(`/tags/ehtag?ns=${ns}&keyword=${keyword}`)
  },
  patchDecided(data: { tag_id?: number, tag: string, ns: string, key: string }) {
    return request.patch<Tag>(`/tags/decided`, data)
  },
}

export const characterApi = {
  create(data: Character) {
    return request.post('/character', data)
  },
  search(data: Partial<CharacterSearchReq>) {
    return request.post('/character/search', data)
  },
  delete(ids: string[]) {
    return request.delete(`/character`, { ids })
  },
  update(data: Character) {
    return request.patch(`/character`, data)
  },
  get(id: number) {
    return request.get(`/character/${id}`)
  },
}

export const personApi = {
  upsert(data: Staff) {
    return request.post('/person', data)
  },
  search(data: Partial<PersonSearchReq>) {
    return request.post('/person/search', data)
  },
  delete(ids: string[]) {
    return request.delete(`/person`, { ids })
  },
  get(id: number) {
    return request.get(`/person/${id}`)
  },
}

export const libraryApi = {
  ls(path: string, onlyNoScrap: boolean) {
    return request.get('/library', { params: { path, only_no_scrap: onlyNoScrap } })
  },
}

export const taskApi = {
  list(data: ListTaskReq) {
    return request.get<TaskListResponse>(`/system_task?type=${data.type}&status=${data.status}&page=${data.page}&page_size=${data.page_size}`)
  },
}

export const policyApi = {
  get() {
    return request.get<Record<string, string>>(`/policy`)
  },
  update(data: UpdatePolicyReq) {
    return request.patch(`/policy`, data)
  },
}
