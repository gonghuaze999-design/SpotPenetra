import type { Buyer, BuyerTag, Deal, MatchResult, ParseResult, SourceRecord } from './types'

// ---------- token 管理 ----------
let token: string | null = localStorage.getItem('sp_token')

export function setToken(t: string | null) {
  token = t
  if (t) localStorage.setItem('sp_token', t)
  else localStorage.removeItem('sp_token')
}

export function getToken() {
  return token
}

// ---------- scope 管理（数据隔离：self=只看自己 / all=admin 全平台）----------
let scope: 'self' | 'all' = 'self'
export function setScope(s: 'self' | 'all') { scope = s }
export function getScope() { return scope }

async function apiFetch(url: string, opts: RequestInit = {}) {
  const headers = new Headers(opts.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (opts.body && !(opts.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const sep = url.includes('?') ? '&' : '?'
  const r = await fetch(url + `${sep}scope=${scope}`, { ...opts, headers })
  if (r.status === 401) {
    setToken(null)
    window.dispatchEvent(new Event('sp-logout'))
  }
  return r
}

// ---------- 货源 ----------
export async function listSources(): Promise<SourceRecord[]> {
  const r = await apiFetch('/api/sources')
  if (!r.ok) return []
  return r.json()
}

export async function parseSource(files: File[], text: string): Promise<ParseResult> {
  const fd = new FormData()
  files.forEach((f) => fd.append('files', f))
  if (text) fd.append('text', text)
  const r = await apiFetch('/api/parse', { method: 'POST', body: fd })
  return r.json()
}

export async function createSource(payload: Partial<SourceRecord>): Promise<SourceRecord> {
  const r = await apiFetch('/api/sources', { method: 'POST', body: JSON.stringify(payload) })
  return r.json()
}

export async function updateSource(id: string, payload: Partial<SourceRecord> & { note?: string }): Promise<SourceRecord> {
  const r = await apiFetch(`/api/sources/${id}`, { method: 'PATCH', body: JSON.stringify(payload) })
  return r.json()
}

export async function deleteSource(id: string): Promise<void> {
  await apiFetch(`/api/sources/${id}`, { method: 'DELETE' })
}

export async function uploadConfigSheets(id: string, files: File[]) {
  const fd = new FormData()
  files.forEach((f) => fd.append('files', f))
  await apiFetch(`/api/sources/${id}/config-sheets`, { method: 'POST', body: fd })
}

export async function uploadContracts(id: string, type: string, files: File[]) {
  const fd = new FormData()
  fd.append('contract_type', type)
  files.forEach((f) => fd.append('files', f))
  await apiFetch(`/api/sources/${id}/contracts`, { method: 'POST', body: fd })
}

export interface ContractInfo {
  id: string
  type: string
  files: { id: string; name: string }[]
}

export async function getContracts(id: string): Promise<ContractInfo[]> {
  const r = await apiFetch(`/api/sources/${id}/contracts`)
  if (!r.ok) return []
  return r.json()
}

export interface ConfigSheetInfo {
  id: string
  name: string
  kind: string
}

export async function getConfigSheets(id: string): Promise<ConfigSheetInfo[]> {
  const r = await apiFetch(`/api/sources/${id}/config-sheets`)
  if (!r.ok) return []
  return r.json()
}

export async function getFileBlob(fileId: string): Promise<Blob | null> {
  const r = await apiFetch(`/api/files/${fileId}/content`)
  if (!r.ok) return null
  return r.blob()
}

export async function getFileText(fileId: string): Promise<string> {
  const r = await apiFetch(`/api/files/${fileId}/text`)
  if (!r.ok) return ''
  const d = await r.json()
  return d.text ?? ''
}

export async function deleteConfigSheetFile(fileId: string): Promise<void> {
  await apiFetch(`/api/config-sheet-files/${fileId}`, { method: 'DELETE' })
}

export async function deleteContractFile(fileId: string): Promise<void> {
  await apiFetch(`/api/contract-files/${fileId}`, { method: 'DELETE' })
}

export async function penetra(id: string): Promise<MatchResult[]> {
  const r = await apiFetch(`/api/sources/${id}/penetra`, { method: 'POST' })
  return r.json()
}

export async function finder(query: string, image?: File): Promise<MatchResult[]> {
  const fd = new FormData()
  if (query) fd.append('query', query)
  if (image) fd.append('image', image)
  const r = await apiFetch('/api/finder', { method: 'POST', body: fd })
  return r.json()
}

export interface LinkData {
  id: string
  source_a_id: string
  source_b_id: string
  type: string
  confidence?: number | null
}

export async function listLinks(): Promise<LinkData[]> {
  const r = await apiFetch('/api/links')
  if (!r.ok) return []
  return r.json()
}

export async function createLink(sourceA: string, sourceB: string, type: string, confidence?: number): Promise<void> {
  await apiFetch('/api/links', { method: 'POST', body: JSON.stringify({ source_a_id: sourceA, source_b_id: sourceB, type, confidence }) })
}

export async function deleteLink(id: string): Promise<void> {
  await apiFetch(`/api/links/${id}`, { method: 'DELETE' })
}

export interface RiskInfo {
  source_id: string
  record_no: string
  type: string
  reason: string
  severity: string
  owner_name?: string | null
}

export async function getRisks(): Promise<RiskInfo[]> {
  const r = await apiFetch('/api/risks')
  if (!r.ok) return []
  return r.json()
}

export interface ChatSource {
  trade_type?: string | null
  price?: number | null
  currency?: string | null
  quantity?: number | null
  location?: string | null
  config_type?: string | null
  config_params?: Record<string, unknown> | null
  seller_entity?: string | null
  trade_flow?: string | null
  status?: string | null
  event_time?: string | null
}

export async function importChat(file: File): Promise<ChatSource[]> {
  const fd = new FormData()
  fd.append('file', file)
  const r = await apiFetch('/api/import-chat', { method: 'POST', body: fd })
  return r.json()
}

// ---------- 认证 ----------
export interface UserInfo {
  id: string
  username: string
  role: string
  phone?: string
  status?: string
}

export async function register(username: string, password: string, phone: string): Promise<void> {
  const r = await apiFetch('/api/auth/register', { method: 'POST', body: JSON.stringify({ username, password, phone }) })
  if (!r.ok) throw new Error((await r.json()).detail ?? '注册失败')
}

export async function login(username: string, password: string): Promise<UserInfo> {
  const r = await apiFetch('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) })
  if (!r.ok) throw new Error((await r.json()).detail ?? '登录失败')
  const d = await r.json()
  setToken(d.token)
  return { id: d.id, username: d.username, role: d.role, phone: d.phone }
}

export async function logout(): Promise<void> {
  await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {})
  setToken(null)
}

export async function me(): Promise<UserInfo> {
  const r = await apiFetch('/api/auth/me')
  if (!r.ok) throw new Error('未登录')
  return r.json()
}

export async function listUsers(): Promise<UserInfo[]> {
  const r = await apiFetch('/api/auth/users')
  return r.json()
}

export async function enableUser(id: string): Promise<void> {
  await apiFetch(`/api/auth/users/${id}/enable`, { method: 'POST' })
}

export async function disableUser(id: string): Promise<void> {
  await apiFetch(`/api/auth/users/${id}/disable`, { method: 'POST' })
}

// ---------- 二期：买家 / 标签 / 跟单 ----------

export interface LicenseOcrResult {
  entity_name?: string
  credit_code?: string
  reg_capital?: string
  reg_date?: string
  address?: string
  legal_rep?: string
  parse_error?: boolean
}

export async function licenseOcr(file: File): Promise<LicenseOcrResult> {
  const fd = new FormData()
  fd.append('file', file)
  const r = await apiFetch('/api/buyers/license-ocr', { method: 'POST', body: fd })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail ?? '识别失败')
  return r.json()
}

export async function listBuyers(): Promise<Buyer[]> {
  const r = await apiFetch('/api/buyers')
  if (!r.ok) return []
  return r.json()
}

export async function createBuyer(payload: Partial<Buyer> & { tag_ids?: string[] }): Promise<Buyer> {
  const r = await apiFetch('/api/buyers', { method: 'POST', body: JSON.stringify(payload) })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail ?? '创建失败')
  return r.json()
}

export async function updateBuyer(id: string, payload: Partial<Buyer> & { tag_ids?: string[] }): Promise<Buyer> {
  const r = await apiFetch(`/api/buyers/${id}`, { method: 'PATCH', body: JSON.stringify(payload) })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail ?? '更新失败')
  return r.json()
}

export async function deleteBuyer(id: string): Promise<void> {
  await apiFetch(`/api/buyers/${id}`, { method: 'DELETE' })
}

export async function uploadBuyerAttachments(id: string, kind: string, files: File[]): Promise<void> {
  const fd = new FormData()
  fd.append('kind', kind)
  files.forEach((f) => fd.append('files', f))
  await apiFetch(`/api/buyers/${id}/attachments`, { method: 'POST', body: fd })
}

export async function deleteBuyerAttachment(buyerId: string, attId: string): Promise<void> {
  await apiFetch(`/api/buyers/${buyerId}/attachments/${attId}`, { method: 'DELETE' })
}

export async function getBuyerAttachmentBlob(buyerId: string, attId: string): Promise<Blob | null> {
  const r = await apiFetch(`/api/buyers/${buyerId}/attachments/${attId}/content`)
  if (!r.ok) return null
  return r.blob()
}

export async function listBuyerTags(): Promise<BuyerTag[]> {
  const r = await apiFetch('/api/buyer-tags')
  if (!r.ok) return []
  return r.json()
}

export async function createBuyerTag(name: string): Promise<BuyerTag> {
  const fd = new FormData()
  fd.append('name', name)
  const r = await apiFetch('/api/buyer-tags', { method: 'POST', body: fd })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail ?? '创建标签失败')
  return r.json()
}

export async function listDeals(): Promise<Deal[]> {
  const r = await apiFetch('/api/deals')
  if (!r.ok) return []
  return r.json()
}

export async function createDeal(payload: { source_id: string; buyer_id: string; expires_in_days?: number; title?: string; remark?: string }): Promise<Deal> {
  const r = await apiFetch('/api/deals', { method: 'POST', body: JSON.stringify(payload) })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail ?? '创建跟单失败')
  return r.json()
}

export async function getDeal(id: string): Promise<Deal> {
  const r = await apiFetch(`/api/deals/${id}`)
  if (!r.ok) throw new Error('跟单不存在')
  return r.json()
}

export async function updateDeal(id: string, payload: { status?: string; title?: string; remark?: string; expires_in_days?: number }): Promise<Deal> {
  const r = await apiFetch(`/api/deals/${id}`, { method: 'PATCH', body: JSON.stringify(payload) })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail ?? '更新失败')
  return r.json()
}

export async function deleteDeal(id: string): Promise<void> {
  await apiFetch(`/api/deals/${id}`, { method: 'DELETE' })
}

export async function addDealLog(id: string, content: string): Promise<void> {
  const fd = new FormData()
  fd.append('content', content)
  await apiFetch(`/api/deals/${id}/logs`, { method: 'POST', body: fd })
}

// ---------- 全局搜索 ----------
export interface SearchResults {
  sources: SourceRecord[]
  buyers: Buyer[]
  deals: Deal[]
}

export async function searchAll(q: string): Promise<SearchResults> {
  const r = await apiFetch(`/api/search?q=${encodeURIComponent(q)}`)
  if (!r.ok) return { sources: [], buyers: [], deals: [] }
  return r.json()
}
