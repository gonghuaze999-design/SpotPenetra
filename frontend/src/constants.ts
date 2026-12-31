export const TRADE_TYPES = ['国内现货', '香港现货', '境外其他地区现货']
export const CONFIG_TYPES = ['B300', 'H200', 'B200', 'GB300', 'GB200', 'H200 SXM模组']
export const BRANDS = ['戴尔', '超微', '技嘉', '华硕', '联想', '英伟达']
export const MEMORY_SPECS = ['2T', '3T', '4T']
export const NETWORKS = ['CX7', 'CX8']
export const COOLINGS = ['液冷', '风冷']
export const CONDITIONS = ['全新整机未拆', '全新整机拆模组', '上架拆机', '入境后组装', '国内组装机']
export const STATUSES = ['放货中', '已交易', '暂停交易', '未知']
export const CURRENCIES = ['CNY', 'USD']
export const CONTRACT_TYPES = ['主合同', '居间服务合同', '意向函', '保密协议', '其他']
export const LINK_TYPES = ['same_source', 'same_batch', 'same_owner', 'same_config', 'suspected']
export const LINK_TYPE_LABEL: Record<string, string> = {
  same_source: '同一货源',
  same_batch: '同一批货',
  same_owner: '同一货主',
  same_config: '同配置',
  suspected: '疑似',
}

// 账户归属配色：按 owner_name 稳定哈希到固定调色板
export const OWNER_PALETTE = ['#38bdf8', '#a78bfa', '#f472b6', '#fb923c', '#34d399', '#818cf8', '#fbbf24']
export function ownerColor(name?: string | null): string {
  if (!name) return '#64748b'
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0
  return OWNER_PALETTE[Math.abs(h) % OWNER_PALETTE.length]
}
