import { useEffect, useState } from 'react'
import { addDealLog, createDeal, deleteDeal, getDeal, listBuyers, listDeals, updateDeal } from '../api'
import type { Buyer, Deal, SourceRecord } from '../types'

const DEAL_STATUS: [string, string, string][] = [
  ['active', '进行中', '#34d399'],
  ['won', '已成交', '#38bdf8'],
  ['paused', '已暂停', '#fbbf24'],
  ['ended', '已结束', '#64748b'],
  ['lost', '货被他人订走', '#f87171'],
]
const TERMINAL: [string, string][] = [['won', '已成交'], ['paused', '已暂停'], ['ended', '已结束'], ['lost', '货被他人订走']]

const statusLabel = (s: string) => DEAL_STATUS.find(([k]) => k === s)?.[1] ?? s
const statusColor = (s: string) => DEAL_STATUS.find(([k]) => k === s)?.[2] ?? '#64748b'
const fmt = (s?: string | null) => (s ? new Date(s).toLocaleString('zh-CN', { hour12: false }) : '—')

function bucket(d: Deal): 'expired' | 'soon' | 'active' | 'done' {
  if (d.status !== 'active') return 'done'
  const diff = new Date(d.expires_at).getTime() - Date.now()
  if (diff < 0) return 'expired'
  if (diff < 24 * 3600 * 1000) return 'soon'
  return 'active'
}

function remainDays(d: Deal): string {
  const diff = new Date(d.expires_at).getTime() - Date.now()
  if (diff < 0) return '已过期'
  const days = diff / 86400000
  if (days < 1) return `${Math.max(1, Math.round(diff / 3600000))} 小时后到期`
  return `${Math.ceil(days)} 天`
}

export default function DealPanel({ onClose, sources, onChanged, initialDealId }: { onClose: () => void; sources: SourceRecord[]; onChanged: () => void; initialDealId?: string | null }) {
  const [mode, setMode] = useState<'list' | 'form' | 'detail'>('list')
  const [deals, setDeals] = useState<Deal[]>([])
  const [buyers, setBuyers] = useState<Buyer[]>([])
  const [viewing, setViewing] = useState<Deal | null>(null)
  const [sourceId, setSourceId] = useState('')
  const [buyerId, setBuyerId] = useState('')
  const [days, setDays] = useState(7)
  const [title, setTitle] = useState('')
  const [remark, setRemark] = useState('')
  const [logText, setLogText] = useState('')
  const [renewDays, setRenewDays] = useState(3)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const refresh = async () => {
    const [ds, bs] = await Promise.all([listDeals(), listBuyers()])
    setDeals(ds); setBuyers(bs)
    return ds
  }
  useEffect(() => {
    refresh().then(() => {
      if (initialDealId) {
        getDeal(initialDealId).then((d) => { setViewing(d); setMode('detail') }).catch(() => {})
      }
    })
  }, [])

  const afterChange = async () => {
    await refresh()
    onChanged()
  }

  const openCreate = () => {
    setSourceId(''); setBuyerId(''); setDays(7); setTitle(''); setRemark(''); setErr('')
    setMode('form')
  }

  const openDetail = async (id: string) => {
    try {
      const d = await getDeal(id)
      setViewing(d); setMode('detail'); setLogText(''); setErr('')
    } catch (e: any) {
      setErr(e.message)
    }
  }

  const save = async () => {
    if (!sourceId || !buyerId) { setErr('请选择货源和买家'); return }
    setBusy(true); setErr('')
    try {
      const d = await createDeal({ source_id: sourceId, buyer_id: buyerId, expires_in_days: days, title: title.trim() || undefined, remark: remark.trim() || undefined })
      await afterChange()
      await openDetail(d.id)
    } catch (e: any) {
      setErr(e.message ?? '创建失败')
    } finally {
      setBusy(false)
    }
  }

  const complete = async (status: string) => {
    if (!viewing) return
    await updateDeal(viewing.id, { status })
    await afterChange()
    await openDetail(viewing.id)
  }

  const renew = async () => {
    if (!viewing) return
    await updateDeal(viewing.id, { expires_in_days: renewDays })
    await afterChange()
    await openDetail(viewing.id)
  }

  const addLog = async () => {
    if (!viewing || !logText.trim()) return
    await addDealLog(viewing.id, logText.trim())
    setLogText('')
    await openDetail(viewing.id)
  }

  const remove = async (d: Deal) => {
    if (window.confirm('确定删除这条跟单？')) {
      await deleteDeal(d.id)
      await afterChange()
      setMode('list')
      setViewing(null)
    }
  }

  // ---------- 列表 ----------
  if (mode === 'list') {
    const groups: { key: 'expired' | 'soon' | 'active' | 'done'; label: string; color: string; list: Deal[] }[] = [
      { key: 'expired', label: '🔴 已过期', color: '#f87171', list: deals.filter((d) => bucket(d) === 'expired') },
      { key: 'soon', label: '🟡 24 小时内到期', color: '#fbbf24', list: deals.filter((d) => bucket(d) === 'soon') },
      { key: 'active', label: '🟢 进行中', color: '#34d399', list: deals.filter((d) => bucket(d) === 'active') },
      { key: 'done', label: '⚪ 已完结', color: '#64748b', list: deals.filter((d) => bucket(d) === 'done') },
    ]
    const n = (k: 'expired' | 'soon' | 'active' | 'done') => deals.filter((d) => bucket(d) === k).length
    return (
      <div className="overlay">
        <div className="panel" style={{ width: 880 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <b>跟单中心</b>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="primary" onClick={openCreate}>+ 新建跟单</button>
              <button className="ghost" onClick={onClose}>关闭</button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 110, padding: 12, border: '1px solid var(--hairline)', borderRadius: 8, background: 'var(--surface)', textAlign: 'center' }}>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#34d399' }}>{n('active')}</div>
              <div className="muted" style={{ fontSize: 12 }}>进行中</div>
            </div>
            <div style={{ flex: 1, minWidth: 110, padding: 12, border: '1px solid var(--hairline)', borderRadius: 8, background: 'var(--surface)', textAlign: 'center' }}>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#fbbf24' }}>{n('soon')}</div>
              <div className="muted" style={{ fontSize: 12 }}>今日到期</div>
            </div>
            <div style={{ flex: 1, minWidth: 110, padding: 12, border: '1px solid var(--hairline)', borderRadius: 8, background: 'var(--surface)', textAlign: 'center' }}>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#f87171' }}>{n('expired')}</div>
              <div className="muted" style={{ fontSize: 12 }}>已过期</div>
            </div>
            <div style={{ flex: 1, minWidth: 110, padding: 12, border: '1px solid var(--hairline)', borderRadius: 8, background: 'var(--surface)', textAlign: 'center' }}>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#64748b' }}>{n('done')}</div>
              <div className="muted" style={{ fontSize: 12 }}>已完结</div>
            </div>
          </div>

          {deals.length > 0 && <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>累计 {deals.length} 单 · 成交 {deals.filter((d) => d.status === 'won').length} 单 · 成交率 {Math.round(deals.filter((d) => d.status === 'won').length / deals.length * 100)}%</div>}
          {deals.length === 0 && <div className="muted">暂无跟单，点「新建跟单」把货源与买家匹配起来</div>}

          {groups.map((g) => g.list.length === 0 ? null : (
            <div key={g.key} style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 12, color: g.color, marginBottom: 6, fontWeight: 600 }}>{g.label} · {g.list.length}</div>
              {g.list.map((d) => (
                <div key={d.id} onClick={() => openDetail(d.id)} style={{ border: '1px solid var(--hairline)', borderLeft: `3px solid ${statusColor(d.status)}`, borderRadius: 8, padding: 10, marginBottom: 7, background: 'var(--surface)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <b className="mono">{d.source?.record_no ?? d.source_id.slice(0, 8)}</b>
                      <span style={{ fontSize: 12, color: 'var(--text-mid)' }}>→</span>
                      <b>{d.buyer?.name ?? d.buyer_id.slice(0, 8)}</b>
                      {d.buyer?.tags?.map((t) => <span key={t} className="pill" style={{ background: 'rgba(167,139,250,.14)', color: 'var(--violet)', boxShadow: 'inset 0 0 0 1px rgba(167,139,250,.25)' }}>{t}</span>)}
                    </div>
                    {d.title && <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{d.title}</div>}
                  </div>
                  <span style={{ fontSize: 12, color: g.key === 'expired' ? '#f87171' : g.key === 'soon' ? '#fbbf24' : 'var(--text-mid)', whiteSpace: 'nowrap' }}>{remainDays(d)}</span>
                  <span style={{ fontSize: 12, color: statusColor(d.status), whiteSpace: 'nowrap' }}>{statusLabel(d.status)}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    )
  }

  // ---------- 新建 ----------
  if (mode === 'form') {
    return (
      <div className="overlay">
        <div className="panel" style={{ width: 560 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <b>新建跟单</b>
            <button className="ghost" onClick={() => setMode('list')}>返回</button>
          </div>

          <div className="field-row"><label>货源</label><div className="val">
            <select value={sourceId} onChange={(e) => setSourceId(e.target.value)} style={{ width: '100%' }}>
              <option value="">请选择货源</option>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.record_no} · {s.config_type ?? ''} · {s.seller_entity ?? ''}</option>)}
            </select>
          </div></div>

          <div className="field-row"><label>买家</label><div className="val">
            <select value={buyerId} onChange={(e) => setBuyerId(e.target.value)} style={{ width: '100%' }}>
              <option value="">请选择买家</option>
              {buyers.map((b) => <option key={b.id} value={b.id}>{b.name}{b.entity_name ? ` · ${b.entity_name}` : ''}</option>)}
            </select>
          </div></div>

          <div className="field-row"><label>有效期</label><div className="val">
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="number" min={1} value={days} onChange={(e) => setDays(parseInt(e.target.value) || 7)} style={{ width: 80 }} />
              <span className="muted" style={{ fontSize: 12 }}>天（现货常见 3 天，默认 7 天）</span>
            </div>
          </div></div>

          <div className="field-row"><label>标题</label><div className="val"><input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="可选，如：B300 整机 100 台" style={{ width: '100%' }} /></div></div>
          <div className="field-row"><label>备注</label><div className="val"><textarea value={remark} onChange={(e) => setRemark(e.target.value)} rows={2} style={{ width: '100%' }} /></div></div>

          {err && <div style={{ color: 'var(--red)', fontSize: 12, marginTop: 8 }}>{err}</div>}

          <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
            <button className="primary" style={{ flex: 1 }} onClick={save} disabled={busy}>{busy ? '创建中…' : '创建跟单'}</button>
            <button onClick={() => setMode('list')}>取消</button>
          </div>
        </div>
      </div>
    )
  }

  // ---------- 详情 ----------
  const d = viewing
  if (!d) return null
  return (
    <div className="overlay">
      <div className="panel" style={{ width: 760 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <b className="mono">{d.source?.record_no ?? d.source_id.slice(0, 8)}</b>
            <span style={{ color: statusColor(d.status) }}>{statusLabel(d.status)}</span>
            <span style={{ fontSize: 12, color: bucket(d) === 'expired' ? '#f87171' : bucket(d) === 'soon' ? '#fbbf24' : 'var(--text-mid)' }}>{remainDays(d)}</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="danger" onClick={() => remove(d)}>删除</button>
            <button className="ghost" onClick={() => setMode('list')}>返回</button>
          </div>
        </div>

        {d.title && <div style={{ fontSize: 13, marginBottom: 10 }}>{d.title}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginBottom: 14 }}>
          <div style={{ border: '1px solid var(--hairline)', borderRadius: 8, padding: 10, background: 'var(--surface)' }}>
            <div style={{ fontSize: 11, color: 'var(--text-low)', marginBottom: 6 }}>货源</div>
            {d.source ? (
              <>
                <div><b>{d.source.record_no}</b></div>
                <div className="muted" style={{ fontSize: 12 }}>{[d.source.config_type, d.source.seller_entity].filter(Boolean).join(' · ') || '—'}</div>
                <div className="muted" style={{ fontSize: 12 }}>{d.source.price != null ? `${d.source.price}万${d.source.currency ?? ''}/台 × ${d.source.quantity ?? '—'}台` : ''}</div>
                <div className="muted" style={{ fontSize: 12 }}>{d.source.status}{d.source.owner_name ? ` · 👤 ${d.source.owner_name}` : ''}</div>
              </>
            ) : <div className="muted">货源已删除</div>}
          </div>
          <div style={{ border: '1px solid var(--hairline)', borderRadius: 8, padding: 10, background: 'var(--surface)' }}>
            <div style={{ fontSize: 11, color: 'var(--text-low)', marginBottom: 6 }}>买家</div>
            {d.buyer ? (
              <>
                <div><b>{d.buyer.name}</b></div>
                <div className="muted" style={{ fontSize: 12 }}>{d.buyer.entity_name ?? '—'}</div>
                <div className="muted" style={{ fontSize: 12 }}>{d.buyer.contact_wechat ? `微信 ${d.buyer.contact_wechat}` : ''}{d.buyer.contact_role === 'middleman' ? ' · 中间人' : ''}</div>
                {d.buyer.tags.length > 0 && <div style={{ marginTop: 4 }}>{d.buyer.tags.map((t) => <span key={t} className="pill" style={{ marginRight: 4, background: 'rgba(167,139,250,.14)', color: 'var(--violet)', boxShadow: 'inset 0 0 0 1px rgba(167,139,250,.25)' }}>{t}</span>)}</div>}
              </>
            ) : <div className="muted">买家已删除</div>}
          </div>
        </div>

        <div className="kv"><span className="k">创建时间</span><span className="v">{fmt(d.created_at)}</span></div>
        <div className="kv"><span className="k">有效期至</span><span className="v">{fmt(d.expires_at)}</span></div>
        {d.remark && <div className="kv"><span className="k">备注</span><span className="v">{d.remark}</span></div>}

        {/* 日志 */}
        <div style={{ fontSize: 11, color: 'var(--text-low)', letterSpacing: '.06em', margin: '14px 0 8px' }}>跟进日志（最新在上）</div>
        <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
          <textarea value={logText} onChange={(e) => setLogText(e.target.value)} rows={2} placeholder="记录当前跟进情况…" style={{ flex: 1 }} />
          <button className="primary" onClick={addLog} disabled={!logText.trim()} style={{ alignSelf: 'flex-end' }}>记录</button>
        </div>
        {(!d.logs || d.logs.length === 0) && <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>暂无日志</div>}
        {(d.logs ?? []).map((l) => (
          <div key={l.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--hairline-soft)' }}>
            <div style={{ fontSize: 11, color: 'var(--text-low)', marginBottom: 3 }}>{fmt(l.created_at)}</div>
            <div style={{ fontSize: 13, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{l.content}</div>
          </div>
        ))}

        {/* 完结 / 续期 */}
        <div style={{ fontSize: 11, color: 'var(--text-low)', letterSpacing: '.06em', margin: '16px 0 8px' }}>操作</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {TERMINAL.map(([k, v]) => (
            <button key={k} className={d.status === k ? 'primary' : ''} style={{ padding: '5px 12px', fontSize: 12 }} onClick={() => complete(k)} disabled={d.status === k}>{v}</button>
          ))}
          <span style={{ width: 1, height: 22, background: 'var(--hairline)', margin: '0 4px' }} />
          <input type="number" min={1} value={renewDays} onChange={(e) => setRenewDays(parseInt(e.target.value) || 3)} style={{ width: 60 }} />
          <button onClick={renew} style={{ fontSize: 12 }}>续期（天）</button>
        </div>
      </div>
    </div>
  )
}
