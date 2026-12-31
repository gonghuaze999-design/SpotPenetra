import { useState } from 'react'
import { createSource, type ChatSource } from '../api'

interface Props {
  sources: ChatSource[]
  onDone: () => void
  onClose: () => void
}

export default function ChatImportPanel({ sources, onDone, onClose }: Props) {
  const [busy, setBusy] = useState(false)
  const valid = sources.filter((s) => s.trade_type || s.config_type || s.price != null || s.quantity != null)

  const saveAll = async () => {
    setBusy(true)
    for (const s of valid) {
      await createSource({
        trade_type: s.trade_type ?? '未知',
        price: s.price ?? null,
        currency: s.currency ?? null,
        quantity: s.quantity ?? null,
        location: s.location ?? null,
        config_type: s.config_type ?? null,
        config_params: s.config_params ?? null,
        seller_entity: s.seller_entity ?? null,
        trade_flow: s.trade_flow ?? null,
        status: s.status ?? '未知',
        event_time: s.event_time ? new Date(s.event_time + 'T00:00:00').toISOString() : undefined,
      } as never)
    }
    setBusy(false)
    onDone()
    onClose()
  }

  return (
    <div className="overlay">
      <div className="panel" style={{ width: 660 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <b>聊天记录解析 · 识别到 {valid.length} 条货源</b>
          <button className="ghost btn-sm" onClick={onClose}>关闭</button>
        </div>

        {valid.length === 0 && <div className="muted">未识别到有效货源信息（可尝试检查导出格式或内容）</div>}

        {valid.map((s, i) => (
          <div key={i} style={{ border: '1px solid var(--hairline)', borderRadius: 8, padding: 10, marginBottom: 8, background: 'var(--surface)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <b className="mono" style={{ fontSize: 13 }}>
                {s.config_type ?? '?'} {s.config_params ? (s.config_params as any).brand ?? '' : ''}
              </b>
              <span className={`pill pill-${s.status ?? '未知'}`}>{s.status ?? '未知'}</span>
            </div>
            <div className="muted" style={{ fontSize: 12, marginTop: 5 }}>
              {s.trade_type} · {s.price != null ? s.price + '万' : '—'}/{s.quantity ?? '—'}台 · {s.location ?? '—'} · {s.seller_entity ?? '货主未知'}
              {s.event_time ? ` · ${s.event_time}` : ''}
            </div>
          </div>
        ))}

        {valid.length > 0 && (
          <button className="primary" style={{ marginTop: 12 }} onClick={saveAll} disabled={busy}>
            {busy ? '入库中…' : `全部入库（${valid.length} 条）`}
          </button>
        )}
      </div>
    </div>
  )
}
