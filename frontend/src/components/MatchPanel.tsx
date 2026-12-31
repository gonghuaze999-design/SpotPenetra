import { useState } from 'react'
import { LINK_TYPES, LINK_TYPE_LABEL, ownerColor } from '../constants'
import type { MatchResult } from '../types'

interface Props {
  title: string
  results: MatchResult[]
  onConfirm?: (r: MatchResult, type: string) => void
  onView?: (r: MatchResult) => void
  onClose: () => void
}

const DIM_LABEL: Record<string, string> = {
  image: '配置单图片', contract: '合同模版', content: '配置内容',
  trade: '交易', owner: '货主', spatio: '时空',
}

export default function MatchPanel({ title, results, onConfirm, onView, onClose }: Props) {
  const [types, setTypes] = useState<Record<string, string>>({})

  return (
    <div className="overlay">
      <div className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <b>{title} · 命中 {results.length} 个候选</b>
          <button className="ghost btn-sm" onClick={onClose}>关闭</button>
        </div>

        {results.length === 0 && <div className="muted">无命中</div>}

        {results.map((r) => (
          <div key={r.candidate_id} style={{ border: '1px solid var(--hairline)', borderRadius: 10, padding: 14, marginBottom: 12, background: 'var(--surface)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <b className="mono" style={{ cursor: onView ? 'pointer' : 'default', textDecoration: onView ? 'underline' : 'none' }} onClick={() => onView?.(r)}>{r.record_no}</b>
              <span className="mono" style={{ color: 'var(--accent)', fontWeight: 700 }}>综合 {r.overall.toFixed(2)}</span>
            </div>

            <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
              {r.trade_type} · {r.location ?? '-'} · {r.price != null ? r.price + '万' : '-'} / {r.quantity ?? '-'}台 · <span className="mono">{r.status}</span>
              {r.owner_name && <span style={{ color: ownerColor(r.owner_name), marginLeft: 4 }}> · 👤 {r.owner_name}</span>}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {Object.entries(r.dimensions)
                .filter(([, v]) => v.present)
                .map(([k, v]) => (
                  <div key={k} style={{ fontSize: 11, color: 'var(--text-mid)', background: 'var(--bg-1)', padding: '3px 9px', borderRadius: 5, border: '1px solid var(--hairline)' }}>
                    {DIM_LABEL[k] ?? k} <b className="mono" style={{ color: 'var(--text-hi)' }}>{v.score.toFixed(2)}</b>
                  </div>
                ))}
            </div>

            <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--hairline)', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              {onView && <button onClick={() => onView(r)}>查看详情</button>}
              {onConfirm && (
                <>
                  <select value={types[r.candidate_id] ?? 'same_source'} onChange={(e) => setTypes((t) => ({ ...t, [r.candidate_id]: e.target.value }))} style={{ fontSize: 12 }}>
                    {LINK_TYPES.map((t) => <option key={t} value={t}>{LINK_TYPE_LABEL[t]}</option>)}
                  </select>
                  <button className="primary" onClick={() => onConfirm(r, types[r.candidate_id] ?? 'same_source')}>确认关联</button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
