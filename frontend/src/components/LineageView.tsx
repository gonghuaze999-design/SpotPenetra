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

  return (
    <div className="overlay">
      <div className="panel" style={{ width: 560 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <b>血缘树 · {cluster.length} 个节点</b>
          <button className="ghost" onClick={onClose}>关闭</button>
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
