import type { RiskInfo } from '../api'
import { ownerColor } from '../constants'

const TYPE_LABEL: Record<string, string> = {
  resold_after_sold: '已交易后再现',
  same_image_multiple: '同图复现',
  owner_drift: '货主漂移',
  incomplete: '信息残缺',
}
const SEV_COLOR: Record<string, string> = { high: '#f87171', medium: '#fbbf24', low: '#64748b' }

export default function RisksPanel({ risks, onClose }: { risks: RiskInfo[]; onClose: () => void }) {
  return (
    <div className="overlay">
      <div className="panel" style={{ width: 640 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <b>风险预警 · {risks.length} 条</b>
          <button className="ghost btn-sm" onClick={onClose}>关闭</button>
        </div>

        {risks.length === 0 && <div className="muted">暂无预警</div>}

        {risks.map((r, i) => (
          <div key={i} style={{ border: '1px solid var(--hairline)', borderLeft: `3px solid ${SEV_COLOR[r.severity] ?? '#64748b'}`, borderRadius: 8, padding: 11, marginBottom: 10, background: 'var(--surface)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <b className="mono">{r.record_no}</b>
                {r.owner_name && <span style={{ fontSize: 11, color: ownerColor(r.owner_name) }}>👤 {r.owner_name}</span>}
              </div>
              <span style={{ fontSize: 11, color: SEV_COLOR[r.severity] ?? '#64748b' }}>{TYPE_LABEL[r.type] ?? r.type}</span>
            </div>
            <div className="muted" style={{ fontSize: 12, marginTop: 5, lineHeight: 1.6 }}>{r.reason}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
