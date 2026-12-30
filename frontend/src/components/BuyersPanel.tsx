import { useEffect, useRef, useState } from 'react'
import {
  createBuyer, createBuyerTag, deleteBuyer, deleteBuyerAttachment, getBuyerAttachmentBlob,
  licenseOcr, listBuyerTags, listBuyers, listDeals, updateBuyer, uploadBuyerAttachments,
} from '../api'
import type { Buyer, BuyerTag, Deal } from '../types'

const CONTACT_ROLES: [string, string][] = [['buyer', '买家'], ['middleman', '中间人']]
const ATT_KINDS: [string, string][] = [['license', '营业执照/注册证书'], ['bank', '资金/银行截图'], ['contract', '合同文档'], ['video', '验资视频'], ['intro', '企业介绍']]

const roleLabel = (r?: string | null) => CONTACT_ROLES.find(([k]) => k === r)?.[1] ?? '—'
const kindLabel = (k: string) => ATT_KINDS.find(([x]) => x === k)?.[1] ?? k
const fmt = (s?: string | null) => (s ? new Date(s).toLocaleString('zh-CN', { hour12: false }) : '—')

interface FormState {
  name: string
  entity_name: string
  credit_code: string
  reg_capital: string
  reg_date: string
  address: string
  legal_rep: string
  contact_name: string
  contact_wechat: string
  contact_role: string
  contact_phone: string
  remark: string
}

const EMPTY: FormState = {
  name: '', entity_name: '', credit_code: '', reg_capital: '', reg_date: '',
  address: '', legal_rep: '', contact_name: '', contact_wechat: '', contact_role: 'buyer', contact_phone: '', remark: '',
}

export default function BuyersPanel({ onClose, initialBuyerId }: { onClose: () => void; initialBuyerId?: string | null }) {
  const [mode, setMode] = useState<'list' | 'form' | 'detail'>('list')
  const [buyers, setBuyers] = useState<Buyer[]>([])
  const [tags, setTags] = useState<BuyerTag[]>([])
  const [deals, setDeals] = useState<Deal[]>([])
  const [search, setSearch] = useState('')
  const [viewing, setViewing] = useState<Buyer | null>(null)
  const [editing, setEditing] = useState<Buyer | null>(null)   // null = 新建
  const [form, setForm] = useState<FormState>(EMPTY)
  const [selTags, setSelTags] = useState<string[]>([])
  const [newTag, setNewTag] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [ocrBusy, setOcrBusy] = useState(false)
  const [ocrTried, setOcrTried] = useState(false)
  const [licenseFile, setLicenseFile] = useState<File | null>(null)
  const [viewAtt, setViewAtt] = useState<{ url: string; kind: string; name: string } | null>(null)
  const [attKind, setAttKind] = useState('license')
  const licenseRef = useRef<HTMLInputElement>(null)
  const attRef = useRef<HTMLInputElement>(null)

  const refresh = async () => {
    const [bs, ts, ds] = await Promise.all([listBuyers(), listBuyerTags(), listDeals()])
    setBuyers(bs); setTags(ts); setDeals(ds)
    return bs
  }
  useEffect(() => {
    refresh().then((bs) => {
      if (initialBuyerId) {
        const b = bs.find((x) => x.id === initialBuyerId)
        if (b) { setViewing(b); setMode('detail') }
      }
    })
  }, [])

  const set = (k: keyof FormState, v: string) => setForm((f) => ({ ...f, [k]: v }))

  const openCreate = () => { setEditing(null); setForm(EMPTY); setSelTags([]); setOcrTried(false); setLicenseFile(null); setErr(''); setMode('form') }
  const openEdit = (b: Buyer) => {
    setEditing(b)
    setForm({
      name: b.name, entity_name: b.entity_name ?? '', credit_code: b.credit_code ?? '',
      reg_capital: b.reg_capital ?? '', reg_date: b.reg_date ?? '', address: b.address ?? '',
      legal_rep: b.legal_rep ?? '', contact_name: b.contact_name ?? '', contact_wechat: b.contact_wechat ?? '',
      contact_role: b.contact_role ?? 'buyer', contact_phone: b.contact_phone ?? '', remark: b.remark ?? '',
    })
    setSelTags(b.tags.map((t) => t.id))
    setOcrTried(false); setLicenseFile(null); setErr('')
    setMode('form')
  }
  const openDetail = async (b: Buyer) => {
    setViewing(b); setMode('detail')
  }

  const runOcr = async (f: File) => {
    setOcrBusy(true); setErr('')
    try {
      const r = await licenseOcr(f)
      setOcrTried(true)
      setLicenseFile(f)
      setForm((prev) => ({
        ...prev,
        entity_name: r.entity_name || prev.entity_name,
        credit_code: r.credit_code || prev.credit_code,
        reg_capital: r.reg_capital || prev.reg_capital,
        reg_date: r.reg_date || prev.reg_date,
        address: r.address || prev.address,
        legal_rep: r.legal_rep || prev.legal_rep,
        name: prev.name || (r.entity_name ? r.entity_name.replace(/有限公司|有限责任公司|股份有限公司|集团|（.*）/g, '').slice(0, 6) : ''),
      }))
    } catch (e: any) {
      setErr(e.message ?? '识别失败，请手动填写')
    } finally {
      setOcrBusy(false)
    }
  }

  const addTag = async () => {
    const n = newTag.trim()
    if (!n) return
    try {
      const t = await createBuyerTag(n)
      setTags((ts) => (ts.some((x) => x.id === t.id) ? ts : [...ts, t]))
      setSelTags((s) => (s.includes(t.id) ? s : [...s, t.id]))
      setNewTag('')
    } catch (e: any) {
      setErr(e.message)
    }
  }

  const save = async () => {
    if (!form.name.trim()) { setErr('缺省名称必填'); return }
    setBusy(true); setErr('')
    try {
      const payload = { ...form, name: form.name.trim(), tag_ids: selTags }
      let b: Buyer
      if (editing) {
        b = await updateBuyer(editing.id, payload)
      } else {
        b = await createBuyer(payload)
      }
      if (licenseFile) {
        await uploadBuyerAttachments(b.id, 'license', [licenseFile]).catch(() => {})
      }
      const freshList = await refresh()
      const fresh = freshList.find((x) => x.id === b.id)
      setViewing(fresh ?? b); setMode('detail')
    } catch (e: any) {
      setErr(e.message ?? '保存失败')
    } finally {
      setBusy(false)
    }
  }

  const doDelete = async (b: Buyer) => {
    if (window.confirm(`确定删除买家「${b.name}」？其历史跟单将保留但关联置空。`)) {
      await deleteBuyer(b.id)
      await refresh()
      setMode('list')
      setViewing(null)
    }
  }

  const uploadAtt = async (files: FileList | null) => {
    if (!files || !files.length || !viewing) return
    setBusy(true)
    try {
      await uploadBuyerAttachments(viewing.id, attKind, Array.from(files))
      await refresh()
      const fresh = (await listBuyers()).find((x) => x.id === viewing.id)
      if (fresh) setViewing(fresh)
    } finally {
      setBusy(false)
      if (attRef.current) attRef.current.value = ''
    }
  }

  const viewAttachment = async (b: Buyer, attId: string, kind: string, name: string) => {
    const blob = await getBuyerAttachmentBlob(b.id, attId)
    if (!blob) return
    const url = URL.createObjectURL(blob)
    setViewAtt({ url, kind, name })
  }

  const downloadAttachment = async (b: Buyer, attId: string, name: string) => {
    const blob = await getBuyerAttachmentBlob(b.id, attId)
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const attType = (name: string, kind: string) => {
    const l = name.toLowerCase()
    if (kind === 'video' || /\.(mp4|mov|webm|m4v)$/.test(l)) return 'video'
    if (/\.pdf$/.test(l)) return 'pdf'
    if (/\.(png|jpe?g|webp|gif|bmp)$/.test(l)) return 'image'
    return 'other'
  }

  const filtered = buyers.filter((b) =>
    !search.trim() ||
    (b.name ?? '').includes(search.trim()) ||
    (b.entity_name ?? '').includes(search.trim()) ||
    (b.contact_wechat ?? '').includes(search.trim()),
  )

  const ocrUnclear = (v: string) => ocrTried && !v.trim()

  // ---------- 列表 ----------
  if (mode === 'list') {
    return (
      <div className="overlay">
        <div className="panel" style={{ width: 880 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <b>买家管理 · {buyers.length}</b>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="primary" onClick={openCreate}>+ 新建买家</button>
              <button className="ghost" onClick={onClose}>关闭</button>
            </div>
          </div>

          <input type="text" placeholder="搜索：缺省名称 / 主体名称 / 微信名" value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: '100%', marginBottom: 12 }} />

          {filtered.length === 0 && <div className="muted">暂无买家，点「新建买家」录入</div>}

          {filtered.map((b) => (
            <div key={b.id} onClick={() => openDetail(b)} style={{ border: '1px solid var(--hairline)', borderRadius: 9, padding: 12, marginBottom: 8, background: 'var(--surface)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <b>{b.name}</b>
                  {b.entity_name && <span className="muted" style={{ fontSize: 12 }}>{b.entity_name}</span>}
                </div>
                <div className="muted" style={{ fontSize: 12, marginTop: 3 }}>
                  {b.contact_wechat ? `微信 ${b.contact_wechat} · ` : ''}{roleLabel(b.contact_role)}
                  {b.contact_name ? ` · ${b.contact_name}` : ''}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', maxWidth: 260 }}>
                {b.tags.map((t) => <span key={t.id} className="pill" style={{ background: 'rgba(167,139,250,.14)', color: 'var(--violet)', boxShadow: 'inset 0 0 0 1px rgba(167,139,250,.25)' }}>{t.name}</span>)}
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  // ---------- 表单 ----------
  if (mode === 'form') {
    return (
      <div className="overlay">
        <div className="panel" style={{ width: 720 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <b>{editing ? '编辑买家' : '新建买家'}</b>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="ghost" onClick={() => setMode(viewing ? 'detail' : 'list')}>返回</button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, padding: 10, border: '1px dashed var(--hairline)', borderRadius: 8 }}>
            <input ref={licenseRef} type="file" accept="image/*,application/pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) runOcr(f); e.target.value = '' }} />
            <button onClick={() => licenseRef.current?.click()} disabled={ocrBusy}>{ocrBusy ? '识别中…' : '📷 上传营业执照/注册证书识别'}</button>
            <span className="muted" style={{ fontSize: 11 }}>支持图片或 PDF（含香港公司注册证书 CIS），识别结果请核对确认后保存，识别不清的字段请手动填写</span>
          </div>

          <div style={{ fontSize: 11, color: 'var(--text-low)', letterSpacing: '.06em', marginBottom: 8 }}>主体信息</div>
          <div className="field-row"><label>缺省名称 *</label><div className="val"><input type="text" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="主体名称缩写，如「深圳某某」" style={{ width: '100%' }} /></div></div>
          <div className="field-row"><label>主体名称</label><div className="val"><input type="text" value={form.entity_name} onChange={(e) => set('entity_name', e.target.value)} style={{ width: '100%', ...(ocrUnclear(form.entity_name) ? { borderColor: 'var(--amber)' } : {}) }} placeholder={ocrUnclear(form.entity_name) ? '识别不清，请手动填写' : ''} /></div></div>
          <div className="field-row"><label>信用代码</label><div className="val"><input type="text" value={form.credit_code} onChange={(e) => set('credit_code', e.target.value)} style={{ width: '100%', ...(ocrUnclear(form.credit_code) ? { borderColor: 'var(--amber)' } : {}) }} placeholder={ocrUnclear(form.credit_code) ? '识别不清，请手动填写' : ''} /></div></div>
          <div className="field-row"><label>注册资本</label><div className="val"><input type="text" value={form.reg_capital} onChange={(e) => set('reg_capital', e.target.value)} style={{ width: '100%' }} /></div></div>
          <div className="field-row"><label>注册时间</label><div className="val"><input type="text" value={form.reg_date} onChange={(e) => set('reg_date', e.target.value)} placeholder="YYYY-MM-DD" style={{ width: '100%' }} /></div></div>
          <div className="field-row"><label>注册地址</label><div className="val"><input type="text" value={form.address} onChange={(e) => set('address', e.target.value)} style={{ width: '100%' }} /></div></div>
          <div className="field-row"><label>法定代表人</label><div className="val"><input type="text" value={form.legal_rep} onChange={(e) => set('legal_rep', e.target.value)} style={{ width: '100%', ...(ocrUnclear(form.legal_rep) ? { borderColor: 'var(--amber)' } : {}) }} placeholder={ocrUnclear(form.legal_rep) ? '识别不清，请手动填写' : ''} /></div></div>

          <div style={{ fontSize: 11, color: 'var(--text-low)', letterSpacing: '.06em', margin: '14px 0 8px' }}>联系人</div>
          <div className="field-row"><label>联系人</label><div className="val"><input type="text" value={form.contact_name} onChange={(e) => set('contact_name', e.target.value)} style={{ width: '100%' }} /></div></div>
          <div className="field-row"><label>微信名</label><div className="val"><input type="text" value={form.contact_wechat} onChange={(e) => set('contact_wechat', e.target.value)} style={{ width: '100%' }} /></div></div>
          <div className="field-row"><label>身份</label><div className="val"><select value={form.contact_role} onChange={(e) => set('contact_role', e.target.value)}>{CONTACT_ROLES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div></div>
          <div className="field-row"><label>手机号</label><div className="val"><input type="text" value={form.contact_phone} onChange={(e) => set('contact_phone', e.target.value)} style={{ width: '100%' }} /></div></div>

          <div style={{ fontSize: 11, color: 'var(--text-low)', letterSpacing: '.06em', margin: '14px 0 8px' }}>标签</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            {tags.map((t) => {
              const on = selTags.includes(t.id)
              return (
                <button key={t.id} className={on ? 'primary' : ''} style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setSelTags((s) => on ? s.filter((x) => x !== t.id) : [...s, t.id])}>{t.name}</button>
              )
            })}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input type="text" placeholder="自定义标签（如：可银行验资）" value={newTag} onChange={(e) => setNewTag(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addTag()} style={{ flex: 1 }} />
            <button onClick={addTag}>添加</button>
          </div>

          <div style={{ fontSize: 11, color: 'var(--text-low)', letterSpacing: '.06em', margin: '14px 0 8px' }}>备注</div>
          <textarea value={form.remark} onChange={(e) => set('remark', e.target.value)} rows={2} style={{ width: '100%' }} />

          {err && <div style={{ color: 'var(--red)', fontSize: 12, marginTop: 10 }}>{err}</div>}

          <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
            <button className="primary" style={{ flex: 1 }} onClick={save} disabled={busy}>{busy ? '保存中…' : '保存'}</button>
            <button onClick={() => setMode(viewing ? 'detail' : 'list')}>取消</button>
          </div>
        </div>
      </div>
    )
  }

  // ---------- 详情 ----------
  const b = viewing
  if (!b) return null
  const myDeals = deals.filter((d) => d.buyer_id === b.id)
  return (
    <div className="overlay">
      <div className="panel" style={{ width: 720 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <b>{b.name}</b>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => openEdit(b)}>编辑</button>
            <button className="danger" onClick={() => doDelete(b)}>删除</button>
            <button className="ghost" onClick={() => setMode('list')}>返回</button>
          </div>
        </div>

        {b.tags.length > 0 && (
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 12 }}>
            {b.tags.map((t) => <span key={t.id} className="pill" style={{ background: 'rgba(167,139,250,.14)', color: 'var(--violet)', boxShadow: 'inset 0 0 0 1px rgba(167,139,250,.25)' }}>{t.name}</span>)}
          </div>
        )}

        <div className="kv"><span className="k">主体名称</span><span className="v">{b.entity_name ?? '—'}</span></div>
        <div className="kv"><span className="k">信用代码</span><span className="v">{b.credit_code ?? '—'}</span></div>
        <div className="kv"><span className="k">注册资本</span><span className="v">{b.reg_capital ?? '—'}</span></div>
        <div className="kv"><span className="k">注册时间</span><span className="v">{b.reg_date ?? '—'}</span></div>
        <div className="kv"><span className="k">注册地址</span><span className="v">{b.address ?? '—'}</span></div>
        <div className="kv"><span className="k">法定代表人</span><span className="v">{b.legal_rep ?? '—'}</span></div>
        <div className="kv"><span className="k">联系人</span><span className="v">{b.contact_name ?? '—'}</span></div>
        <div className="kv"><span className="k">微信名</span><span className="v">{b.contact_wechat ?? '—'}</span></div>
        <div className="kv"><span className="k">身份</span><span className="v">{roleLabel(b.contact_role)}</span></div>
        <div className="kv"><span className="k">手机号</span><span className="v">{b.contact_phone ?? '—'}</span></div>
        {b.remark && <div className="kv"><span className="k">备注</span><span className="v">{b.remark}</span></div>}

        <div style={{ fontSize: 11, color: 'var(--text-low)', letterSpacing: '.06em', margin: '14px 0 8px' }}>附件</div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
          <select value={attKind} onChange={(e) => setAttKind(e.target.value)} style={{ width: 140 }}>{ATT_KINDS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input ref={attRef} type="file" accept="image/*,video/*,.pdf,.doc,.docx" multiple hidden onChange={(e) => uploadAtt(e.target.files)} />
          <button onClick={() => attRef.current?.click()} disabled={busy}>上传（可多选）</button>
        </div>
        {b.attachments.length === 0 && <div className="muted" style={{ fontSize: 12 }}>暂无附件</div>}
        {b.attachments.map((a) => (
          <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', fontSize: 13 }}>
            <span onClick={() => viewAttachment(b, a.id, a.kind, a.name)} style={{ cursor: 'pointer', color: 'var(--blue)', flex: 1 }}>{a.kind === 'video' ? '🎬' : a.kind === 'license' ? '🪪' : '📎'} {a.name}</span>
            <span className="muted" style={{ fontSize: 11 }}>{kindLabel(a.kind)}</span>
            <button className="ghost" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => downloadAttachment(b, a.id, a.name)}>⬇ 下载</button>
            <button className="danger" style={{ padding: '2px 8px', fontSize: 11 }} onClick={async () => { await deleteBuyerAttachment(b.id, a.id); await refresh(); setViewing((await listBuyers()).find((x) => x.id === b.id) ?? null) }}>删除</button>
          </div>
        ))}

        <div style={{ fontSize: 11, color: 'var(--text-low)', letterSpacing: '.06em', margin: '14px 0 8px' }}>历史跟单 · {myDeals.length}（成交 {myDeals.filter((d) => d.status === 'won').length}）</div>
        {myDeals.length === 0 && <div className="muted" style={{ fontSize: 12 }}>暂无跟单记录</div>}
        {myDeals.map((d) => (
          <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', borderBottom: '1px solid var(--hairline-soft)', fontSize: 13 }}>
            <span className="mono">{d.source?.record_no ?? d.source_id.slice(0, 8)}</span>
            <span className="muted" style={{ fontSize: 12 }}>{fmt(d.created_at)}</span>
          </div>
        ))}
      </div>

      {viewAtt && (
        <div className="overlay" style={{ zIndex: 60 }}>
          <div className="panel" style={{ width: 640, maxHeight: '88vh' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 }}>
              <b style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{viewAtt.name}</b>
              <a href={viewAtt.url} download={viewAtt.name}><button className="ghost" style={{ padding: '4px 10px', fontSize: 12 }}>⬇ 下载</button></a>
              <button className="ghost" onClick={() => { URL.revokeObjectURL(viewAtt.url); setViewAtt(null) }}>关闭</button>
            </div>
            {attType(viewAtt.name, viewAtt.kind) === 'video'
              ? <video src={viewAtt.url} controls style={{ width: '100%', maxHeight: '70vh' }} />
              : attType(viewAtt.name, viewAtt.kind) === 'pdf'
                ? <iframe src={viewAtt.url} title={viewAtt.name} style={{ width: '100%', height: '70vh', border: 'none', borderRadius: 8 }} />
                : attType(viewAtt.name, viewAtt.kind) === 'image'
                  ? <img src={viewAtt.url} style={{ width: '100%', borderRadius: 8 }} />
                  : <div className="muted" style={{ padding: '40px 0', textAlign: 'center' }}>该文件类型不支持在线预览，请点击上方「⬇ 下载」查看</div>}
          </div>
        </div>
      )}
    </div>
  )
}
