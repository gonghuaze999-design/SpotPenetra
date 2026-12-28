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
