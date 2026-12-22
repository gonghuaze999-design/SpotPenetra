import type { MatchResult, ParseResult, SourceRecord } from './types'

export async function listSources(): Promise<SourceRecord[]> {
  const r = await fetch('/api/sources')
  return r.json()
}

export async function parseSource(files: File[], text: string): Promise<ParseResult> {
  const fd = new FormData()
  files.forEach((f) => fd.append('files', f))
  if (text) fd.append('text', text)
  const r = await fetch('/api/parse', { method: 'POST', body: fd })
  return r.json()
}

export async function createSource(payload: Partial<SourceRecord>): Promise<SourceRecord> {
  const r = await fetch('/api/sources', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return r.json()
}

export async function updateSource(id: string, payload: Partial<SourceRecord>): Promise<SourceRecord> {
  const r = await fetch(`/api/sources/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return r.json()
}

export async function deleteSource(id: string): Promise<void> {
  await fetch(`/api/sources/${id}`, { method: 'DELETE' })
}

export async function uploadConfigSheets(id: string, files: File[]) {
  const fd = new FormData()
  files.forEach((f) => fd.append('files', f))
  await fetch(`/api/sources/${id}/config-sheets`, { method: 'POST', body: fd })
}

export async function uploadContracts(id: string, type: string, files: File[]) {
  const fd = new FormData()
  fd.append('contract_type', type)
  files.forEach((f) => fd.append('files', f))
  await fetch(`/api/sources/${id}/contracts`, { method: 'POST', body: fd })
}

export interface ContractInfo {
  id: string
  type: string
  files: { id: string; name: string }[]
}

export async function getContracts(id: string): Promise<ContractInfo[]> {
  const r = await fetch(`/api/sources/${id}/contracts`)
  return r.json()
}

export interface RiskInfo {
  source_id: string
  record_no: string
  type: string
  reason: string
  severity: string
}

export async function getRisks(): Promise<RiskInfo[]> {
  const r = await fetch('/api/risks')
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
  const r = await fetch('/api/import-chat', { method: 'POST', body: fd })
  return r.json()
}

export async function penetra(id: string): Promise<MatchResult[]> {
  const r = await fetch(`/api/sources/${id}/penetra`, { method: 'POST' })
  return r.json()
}

export async function finder(query: string, image?: File): Promise<MatchResult[]> {
  const fd = new FormData()
  if (query) fd.append('query', query)
  if (image) fd.append('image', image)
  const r = await fetch('/api/finder', { method: 'POST', body: fd })
  return r.json()
}

export interface LinkData {
  id: string
  source_a_id: string
  source_b_id: string
  type: string
}

export async function listLinks(): Promise<LinkData[]> {
  const r = await fetch('/api/links')
  return r.json()
}

export async function createLink(sourceA: string, sourceB: string, type: string): Promise<void> {
  await fetch('/api/links', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source_a_id: sourceA, source_b_id: sourceB, type }),
  })
}

export async function deleteLink(id: string): Promise<void> {
  await fetch(`/api/links/${id}`, { method: 'DELETE' })
}
