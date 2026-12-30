export interface ConfigParams {
  brand?: string
  memory_spec?: string
  network?: string
  cooling?: string
  condition?: string
  gpu_count?: number
  [key: string]: unknown
}

export interface SourceRecord {
  id: string
  record_no: string
  event_time: string
  created_at: string
  updated_at: string
  trade_type: string
  price?: number | null
  currency?: string | null
  quantity?: number | null
  location?: string | null
  config_type?: string | null
  config_params?: ConfigParams | null
  seller_entity?: string | null
  trade_flow?: string | null
  remark?: string | null
  status: string
  cluster_id?: string | null
  scan_state: string
  owner_id?: string | null
  owner_name?: string | null
  follow_expires?: string | null
}

// ---------- 二期：买家 / 标签 / 跟单 ----------
export interface BuyerTag {
  id: string
  name: string
}

export interface BuyerAttachment {
  id: string
  kind: string
  name: string
  mime?: string
}

export interface Buyer {
  id: string
  owner_id: string
  name: string
  entity_name?: string | null
  credit_code?: string | null
  reg_capital?: string | null
  reg_date?: string | null
  address?: string | null
  legal_rep?: string | null
  contact_name?: string | null
  contact_wechat?: string | null
  contact_role?: string | null
  contact_phone?: string | null
  remark?: string | null
  tags: BuyerTag[]
  attachments: BuyerAttachment[]
  created_at: string
  updated_at: string
}

export interface DealSourceSummary {
  id: string
  record_no: string
  config_type?: string | null
  config_params?: Record<string, unknown> | null
  price?: number | null
  currency?: string | null
  quantity?: number | null
  location?: string | null
  status?: string | null
  seller_entity?: string | null
  owner_name?: string | null
}

export interface DealBuyerSummary {
  id: string
  name: string
  entity_name?: string | null
  contact_name?: string | null
  contact_wechat?: string | null
  contact_role?: string | null
  tags: string[]
}

export interface DealLog {
  id: string
  content: string
  created_at: string
}

export interface Deal {
  id: string
  owner_id: string
  source_id: string
  buyer_id: string
  title?: string | null
  status: string
  expires_at: string
  remark?: string | null
  created_at: string
  updated_at: string
  completed_at?: string | null
  source?: DealSourceSummary | null
  buyer?: DealBuyerSummary | null
  logs?: DealLog[]
}

export interface ParseResult {
  trade_type?: string | null
  price?: number | null
  currency?: string | null
  quantity?: number | null
  location?: string | null
  config_type?: string | null
  config_params?: ConfigParams | null
  seller_entity?: string | null
  trade_flow?: string | null
  status?: string | null
  fields_confidence?: Record<string, number> | null
}

export interface MatchResult {
  candidate_id: string
  record_no: string
  event_time: string
  overall: number
  dimensions: Record<string, { score: number; present: boolean }>
  trade_type?: string
  price?: number | null
  quantity?: number | null
  status?: string
  location?: string
  seller_entity?: string
  owner_name?: string | null
}
