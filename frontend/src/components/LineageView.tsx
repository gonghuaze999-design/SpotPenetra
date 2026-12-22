import type { SourceRecord } from '../types'
import type { LinkData } from './Timeline'

interface Props {
  source: SourceRecord
  sources: SourceRecord[]
  links: LinkData[]
  onClose: () => void
}

const LINK_LABEL: Record<string, string> = {
  same_source: '同一货源',
  same_batch: '同一批货',
  same_owner: '同一货主',
  same_config: '同配置',
  suspected: '疑似',
}

export default function LineageView({ source, sources, links, onClose }: Props) {
  // 并查集找血缘簇
  const parent: Record<string, string> = {}
  const find = (a: string): string => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a] } return a }
  const union = (a: string, b: string) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra }
  sources.forEach((s) => { parent[s.id] = s.id })
  links.forEach((l) => {
    if (parent[l.source_a_id] == null) parent[l.source_a_id] = l.source_a_id
    if (parent[l.source_b_id] == null) parent[l.source_b_id] = l.source_b_id
    union(l.source_a_id, l.source_b_id)
  })

  const root = find(source.id)
  const cluster = sources.filter((s) => find(s.id) === root)
    .sort((a, b) => new Date(a.event_time).getTime() - new Date(b.event_time).getTime())
  const linkByPair = new Map<string, string>()
  links.forEach((l) => {
    if (find(l.source_a_id) === root) {
      linkByPair.set(`${l.source_a_id}-${l.source_b_id}`, l.type)
      linkByPair.set(`${l.source_b_id}-${l.source_a_id}`, l.type)
    }
  })

  const handleExport = () => {
    const rows = cluster.map((s, i) => {
      const prev = i > 0 ? cluster[i - 1] : null
      const type = prev ? linkByPair.get(`${prev.id}-${s.id}`) : null
      return `<tr>
        <td>${new Date(s.event_time).toISOString().slice(0, 10)}</td>
        <td>${s.record_no}</td>
        <td>${s.config_type ?? '—'}</td>
        <td>${s.seller_entity ?? '货主未知'}</td>
        <td>${s.price != null ? `${s.price}万${s.currency ?? ''}` : '—'}</td>
        <td>${s.quantity ?? '—'}台</td>
        <td>${s.status}</td>
        <td>${type ? (LINK_LABEL[type] ?? type) : '—'}</td>
      </tr>`
    }).join('')
    const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>货源血缘还原报告</title>
<style>
  body{font-family:"PingFang SC","Microsoft YaHei",sans-serif;margin:32px;color:#1a2332;line-height:1.6}
  h1{font-size:20px;border-bottom:2px solid #0f766e;padding-bottom:10px;margin:0 0 8px}
  .meta{color:#5b6b7a;font-size:13px;margin-bottom:24px}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{border:1px solid #d8dee4;padding:8px 10px;text-align:left}
  th{background:#e6f2f0;color:#0b5d57}
  tr:nth-child(even) td{background:#f4f6f8}
  .foot{margin-top:24px;font-size:12px;color:#8a94a0}
</style></head><body>
<h1>货源血缘还原报告</h1>
<div class="meta">标的：${source.record_no} · ${source.config_type ?? '—'} · 血缘节点 ${cluster.length} 个 · 生成时间 ${new Date().toLocaleString('zh-CN')}</div>
<table><thead><tr><th>时间</th><th>编号</th><th>型号</th><th>货主</th><th>价格</th><th>数量</th><th>状态</th><th>关联</th></tr></thead>
<tbody>${rows}</tbody></table>
<div class="foot">本报告由 SpotPenetra 自动生成，用于货源流转复盘与空单甄别。</div>
</body></html>`
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${source.record_no}_血缘报告.html`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="overlay">
      <div className="panel" style={{ width: 560 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <b>血缘树 · {cluster.length} 个节点</b>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="primary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={handleExport}>导出报告</button>
            <button className="ghost" onClick={onClose}>关闭</button>
          </div>
        </div>

        {cluster.length <= 1 && <div className="muted">该货源暂无关联关系</div>}

        {cluster.map((s, i) => {
          const prev = i > 0 ? cluster[i - 1] : null
          const type = prev ? linkByPair.get(`${prev.id}-${s.id}`) : null
          const isCur = s.id === source.id
          return (
            <div key={s.id}>
              {prev && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingLeft: 24, height: 22 }}>
                  <span style={{ color: 'var(--text-low)' }}>↓</span>
                  {type && <span style={{ fontSize: 11, color: 'var(--accent)' }}>{LINK_LABEL[type] ?? type}</span>}
                  {!type && <span style={{ fontSize: 11, color: 'var(--text-low)' }}>间接关联</span>}
                </div>
              )}
              <div style={{ border: `1px solid ${isCur ? '#2dd4bf' : 'var(--hairline)'}`, borderRadius: 8, padding: 10, background: isCur ? 'rgba(45,212,191,0.06)' : 'var(--surface)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <b className="mono" style={{ fontSize: 13 }}>{s.record_no}</b>
                  <span className={`pill pill-${s.status}`}>{s.status}</span>
                </div>
                <div className="muted" style={{ fontSize: 12, marginTop: 5, lineHeight: 1.6 }}>
                  {new Date(s.event_time).toISOString().slice(0, 10)} · {s.config_type ?? '—'}
                  {s.seller_entity ? ` · ${s.seller_entity}` : ' · 货主未知'}
                  <br />
                  {s.price != null ? `${s.price}万${s.currency ?? ''}/台 · ` : ''}{s.quantity ?? '—'}台
                  {s.remark ? ` · ${s.remark}` : ''}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
