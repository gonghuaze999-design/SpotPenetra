import { useRef, useState } from 'react'
import { createSource, parseSource, uploadConfigSheets, uploadContracts } from '../api'
import { BRANDS, CONDITIONS, CONFIG_TYPES, CONTRACT_TYPES, COOLINGS, CURRENCIES, MEMORY_SPECS, NETWORKS, STATUSES, TRADE_TYPES } from '../constants'
import type { ConfigParams, ParseResult } from '../types'

interface Props {
  onCreated: () => void
  onClose: () => void
}

interface ContractGroup {
  type: string
  files: File[]
}

function Select({ label, value, options, onChange, allowEmpty }: { label: string; value: string; options: string[]; onChange: (v: string) => void; allowEmpty?: boolean }) {
  return (
    <div className="field-row">
      <label>{label}</label>
      <select className="val" value={value} onChange={(e) => onChange(e.target.value)}>
        {allowEmpty && <option value="">—</option>}
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  )
}

function Text({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="field-row">
      <label>{label}</label>
      <input className="val" type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  )
}

export default function SourceForm({ onCreated, onClose }: Props) {
  const [images, setImages] = useState<File[]>([])
  const [contracts, setContracts] = useState<ContractGroup[]>([])
  const [text, setText] = useState('')
  const [parsed, setParsed] = useState<ParseResult | null>(null)
  const [cp, setCp] = useState<ConfigParams>({})
  const [remark, setRemark] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const contractRef = useRef<HTMLInputElement>(null)
  const contractTarget = useRef(0)

  const onParse = async () => {
    setBusy(true)
    try {
      const r = await parseSource(images, text)
      setParsed(r)
      setCp(r.config_params ?? {})
      setRemark('')
    } finally {
      setBusy(false)
    }
  }

  const setField = (k: keyof ParseResult, v: string) => setParsed((p) => ({ ...p, [k]: v }))
  const setCpField = (k: keyof ConfigParams, v: string) => setCp((c) => ({ ...c, [k]: v }))

  const addContract = () => setContracts((cs) => [...cs, { type: '主合同', files: [] }])
  const pickContract = (i: number) => { contractTarget.current = i; contractRef.current?.click() }
  const onContractFiles = (files: File[]) => {
    const i = contractTarget.current
    setContracts((cs) => cs.map((c, idx) => idx === i ? { ...c, files: [...c.files, ...files] } : c))
  }
  const removeContract = (i: number) => setContracts((cs) => cs.filter((_, idx) => idx !== i))
  const setContractType = (i: number, t: string) => setContracts((cs) => cs.map((c, idx) => idx === i ? { ...c, type: t } : c))

  const price = parsed?.price ?? 0
  const quantity = parsed?.quantity ?? 0
  const total = price && quantity ? price * quantity : null

  const onSave = async () => {
    if (!parsed) return
    const payload = {
      trade_type: parsed.trade_type ?? '未知',
      price: parsed.price ?? null,
      currency: parsed.currency ?? null,
      quantity: parsed.quantity ?? null,
      location: parsed.location ?? null,
      config_type: parsed.config_type ?? null,
      config_params: Object.keys(cp).length ? cp : null,
      seller_entity: parsed.seller_entity ?? null,
      trade_flow: parsed.trade_flow ?? null,
      remark: remark || null,
      status: parsed.status ?? '未知',
    }
    const src = await createSource(payload)
    if (images.length) await uploadConfigSheets(src.id, images)
    for (const c of contracts) {
      if (c.files.length) await uploadContracts(src.id, c.type, c.files)
    }
    onCreated()
    onClose()
  }

  return (
    <div className="overlay">
      <div className="panel" style={{ width: 820 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
          <b>新货源</b>
          <button className="ghost" onClick={onClose}>返回</button>
        </div>

        <div style={{ border: '1px dashed var(--hairline)', borderRadius: 10, padding: 16, marginBottom: 14 }}>
          <textarea
            placeholder="粘贴聊天记录 / 直接输入说明…"
            style={{ width: '100%', background: 'transparent', border: 'none', color: 'var(--text-hi)', minHeight: 200, resize: 'vertical' }}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />

          <div style={{ display: 'flex', gap: 8, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <button onClick={() => fileRef.current?.click()}>+ 添加配置单 {images.length ? `(${images.length})` : ''}</button>
            <button onClick={addContract}>+ 添加合同</button>
          </div>

          <input ref={fileRef} type="file" multiple accept="image/*,.pdf" hidden onChange={(e) => { const fs = Array.from(e.target.files ?? []); setImages((prev) => [...prev, ...fs]); e.target.value = '' }} />
          <input ref={contractRef} type="file" multiple hidden onChange={(e) => { onContractFiles(Array.from(e.target.files ?? [])); e.target.value = '' }} />

          {/* 配置单预览 */}
          {images.length > 0 && (
            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              {images.map((f, i) => (
                f.type.startsWith('image/')
                  ? <img key={`img-${i}`} src={URL.createObjectURL(f)} alt="" style={{ width: 64, height: 44, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--hairline)' }} />
                  : <span key={`img-${i}`} style={{ fontSize: 11, color: 'var(--text-mid)', padding: '6px 10px', border: '1px solid var(--hairline)', borderRadius: 6 }}>📄 {f.name}</span>
              ))}
            </div>
          )}

          {/* 多份合同 */}
          {contracts.map((c, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <select value={c.type} onChange={(e) => setContractType(i, e.target.value)} style={{ width: 130 }}>
                {CONTRACT_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
              <button onClick={() => pickContract(i)}>选择文件 {c.files.length ? `(${c.files.length})` : ''}</button>
              <span style={{ fontSize: 11, color: 'var(--text-mid)' }}>{c.files.map((f) => f.name).join('、')}</span>
              <button className="danger" style={{ padding: '2px 8px', fontSize: 12 }} onClick={() => removeContract(i)}>×</button>
            </div>
          ))}
        </div>

        <button className="primary" onClick={onParse} disabled={busy}>
          {busy ? '解析中…' : '🔍 一键解析'}
        </button>

        {parsed && (
          <div style={{ marginTop: 18 }}>
            <div style={{ borderTop: '1px solid var(--hairline)', paddingTop: 16 }}>
              <div className="field-row">
                <label>交易类型</label>
                <div className="val" style={{ display: 'flex', gap: 10 }}>
                  <select style={{ flex: 1 }} value={parsed.trade_type ?? ''} onChange={(e) => setField('trade_type', e.target.value)}>
                    {TRADE_TYPES.map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <select style={{ flex: 1 }} value={parsed.status ?? ''} onChange={(e) => setField('status', e.target.value)}>
                    {STATUSES.map((o) => <option key={o}>{o}</option>)}
                  </select>
                </div>
              </div>

              <Select label="型号类型" value={parsed.config_type ?? ''} options={CONFIG_TYPES} onChange={(v) => setField('config_type', v)} allowEmpty />
              <Select label="厂商" value={cp.brand ?? ''} options={BRANDS} onChange={(v) => setCpField('brand', v)} allowEmpty />
              <Select label="显存规格" value={cp.memory_spec ?? ''} options={MEMORY_SPECS} onChange={(v) => setCpField('memory_spec', v)} allowEmpty />
              <Select label="网卡" value={cp.network ?? ''} options={NETWORKS} onChange={(v) => setCpField('network', v)} allowEmpty />
              <Select label="散热" value={cp.cooling ?? ''} options={COOLINGS} onChange={(v) => setCpField('cooling', v)} allowEmpty />
              <Select label="整机状态" value={cp.condition ?? ''} options={CONDITIONS} onChange={(v) => setCpField('condition', v)} allowEmpty />

              <div className="field-row">
                <label>单价(万元/台)</label>
                <input className="val" type="text" value={parsed.price ?? ''} onChange={(e) => setField('price', e.target.value)} />
                <select style={{ width: 90 }} value={parsed.currency ?? 'CNY'} onChange={(e) => setField('currency', e.target.value)}>
                  {CURRENCIES.map((o) => <option key={o}>{o}</option>)}
                </select>
              </div>
              <div className="field-row">
                <label>数量(台)</label>
                <input className="val" type="text" value={parsed.quantity ?? ''} onChange={(e) => setField('quantity', e.target.value)} />
                <label style={{ width: 'auto' }}>总价</label>
                <span className="mono val" style={{ color: 'var(--accent)' }}>{total != null ? `${total}万${parsed.currency ?? ''}` : '—'}</span>
              </div>

              <Text label="所在地" value={parsed.location ?? ''} onChange={(v) => setField('location', v)} />
              <Text label="货方主体" value={parsed.seller_entity ?? ''} onChange={(v) => setField('seller_entity', v)} />
              <Text label="交易流程" value={parsed.trade_flow ?? ''} onChange={(v) => setField('trade_flow', v)} />

              <div className="field-row" style={{ alignItems: 'flex-start' }}>
                <label>备注</label>
                <textarea className="val" placeholder="大小合同 / 其他非标约定事项…" style={{ minHeight: 70 }} value={remark} onChange={(e) => setRemark(e.target.value)} />
              </div>
            </div>
            <button className="primary" onClick={onSave} style={{ marginTop: 14 }}>入库</button>
          </div>
        )}
      </div>
    </div>
  )
}
