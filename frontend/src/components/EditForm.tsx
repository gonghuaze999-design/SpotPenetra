import { useEffect, useRef, useState } from 'react'
import { deleteConfigSheetFile, deleteContractFile, getConfigSheets, getContracts, updateSource, uploadConfigSheets, uploadContracts } from '../api'
import type { ConfigSheetInfo, ContractInfo } from '../api'
import { BRANDS, CONDITIONS, CONFIG_TYPES, CONTRACT_TYPES, COOLINGS, CURRENCIES, MEMORY_SPECS, NETWORKS, STATUSES, TRADE_TYPES } from '../constants'
import type { ConfigParams, SourceRecord } from '../types'

interface Props {
  source: SourceRecord
  onSaved: () => void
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

const Attach = ({ name, onDel }: { name: string; onDel: () => void }) => (
  <span onClick={onDel} title="点击删除" style={{ cursor: 'pointer', fontSize: 11, color: 'var(--text-mid)', padding: '5px 10px', border: '1px solid var(--hairline)', borderRadius: 6, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
    📄 {name} <b style={{ color: 'var(--red)' }}>×</b>
  </span>
)

export default function EditForm({ source, onSaved, onClose }: Props) {
  const [tradeType, setTradeType] = useState(source.trade_type)
  const [configType, setConfigType] = useState(source.config_type ?? '')
  const [status, setStatus] = useState(source.status)
  const [price, setPrice] = useState(source.price != null ? String(source.price) : '')
  const [currency, setCurrency] = useState(source.currency ?? 'CNY')
  const [quantity, setQuantity] = useState(source.quantity != null ? String(source.quantity) : '')
  const [location, setLocation] = useState(source.location ?? '')
  const [seller, setSeller] = useState(source.seller_entity ?? '')
  const [tradeFlow, setTradeFlow] = useState(source.trade_flow ?? '')
  const [remark, setRemark] = useState(source.remark ?? '')
  const [cp, setCp] = useState<ConfigParams>(source.config_params ?? {})
  const [busy, setBusy] = useState(false)

  // 附件
  const [configSheets, setConfigSheets] = useState<ConfigSheetInfo[]>([])
  const [contracts, setContracts] = useState<ContractInfo[]>([])
  const [newImages, setNewImages] = useState<File[]>([])
  const [newGroups, setNewGroups] = useState<ContractGroup[]>([])
  const fileRef = useRef<HTMLInputElement>(null)
  const contractRef = useRef<HTMLInputElement>(null)
  const contractTarget = useRef(0)

  useEffect(() => {
    getConfigSheets(source.id).then(setConfigSheets).catch(() => {})
    getContracts(source.id).then(setContracts).catch(() => {})
  }, [source.id])

  const setCpField = (k: keyof ConfigParams, v: string) => setCp((c) => ({ ...c, [k]: v }))
  const total = price && quantity ? parseFloat(price) * parseInt(quantity) : null

  const removeConfigSheet = async (id: string) => {
    if (!window.confirm('确定删除该配置单附件？删除后不可恢复。')) return
    await deleteConfigSheetFile(id)
    setConfigSheets((cs) => cs.filter((f) => f.id !== id))
  }
  const removeContractFile = async (tplId: string, fileId: string) => {
    if (!window.confirm('确定删除该合同附件？删除后不可恢复。')) return
    await deleteContractFile(fileId)
    setContracts((cs) => cs.map((c) => c.id === tplId ? { ...c, files: c.files.filter((f) => f.id !== fileId) } : c).filter((c) => c.files.length > 0))
  }

  const addGroup = () => setNewGroups((g) => [...g, { type: '主合同', files: [] }])
  const pickContract = (i: number) => { contractTarget.current = i; contractRef.current?.click() }
  const onContractFiles = (files: File[]) => {
    const i = contractTarget.current
    setNewGroups((g) => g.map((c, idx) => idx === i ? { ...c, files: [...c.files, ...files] } : c))
  }
  const removeGroup = (i: number) => setNewGroups((g) => g.filter((_, idx) => idx !== i))
  const setGroupType = (i: number, t: string) => setNewGroups((g) => g.map((c, idx) => idx === i ? { ...c, type: t } : c))

  const save = async () => {
    setBusy(true)
    try {
      await updateSource(source.id, {
        trade_type: tradeType, config_type: configType || null, status,
        price: price ? parseFloat(price) : null, currency,
        quantity: quantity ? parseInt(quantity) : null,
        location: location || null, seller_entity: seller || null,
        trade_flow: tradeFlow || null, remark: remark || null,
        config_params: Object.keys(cp).length ? cp : null, note: '手动编辑',
      })
      if (newImages.length) await uploadConfigSheets(source.id, newImages)
      for (const g of newGroups) if (g.files.length) await uploadContracts(source.id, g.type, g.files)
      onSaved()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="overlay">
      <div className="panel" style={{ width: 820 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
          <b>编辑货源 · <span className="mono">{source.record_no}</span></b>
          <button className="ghost" onClick={onClose}>返回</button>
        </div>

        {/* 附件管理 */}
        <div style={{ border: '1px dashed var(--hairline)', borderRadius: 10, padding: 12, marginBottom: 14 }}>
          <div style={{ fontSize: 12, color: 'var(--text-low)', marginBottom: 6 }}>附件（点击可删除）</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            {configSheets.map((f) => <Attach key={f.id} name={f.name} onDel={() => removeConfigSheet(f.id)} />)}
            {contracts.map((c) => c.files.map((f) => <Attach key={f.id} name={`${c.type}·${f.name}`} onDel={() => removeContractFile(c.id, f.id)} />))}
            {configSheets.length === 0 && contracts.length === 0 && <span style={{ fontSize: 11, color: 'var(--text-low)' }}>暂无附件</span>}
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button onClick={() => fileRef.current?.click()}>+ 配置单 {newImages.length ? `(${newImages.length})` : ''}</button>
            <button onClick={addGroup}>+ 合同</button>
          </div>
          <input ref={fileRef} type="file" multiple accept="image/*,.pdf" hidden onChange={(e) => { const fs = Array.from(e.target.files ?? []); setNewImages((prev) => [...prev, ...fs]); e.target.value = '' }} />
          <input ref={contractRef} type="file" multiple hidden onChange={(e) => { onContractFiles(Array.from(e.target.files ?? [])); e.target.value = '' }} />
          {newGroups.map((g, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
              <select value={g.type} onChange={(e) => setGroupType(i, e.target.value)} style={{ width: 130 }}>
                {CONTRACT_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
              <button onClick={() => pickContract(i)}>选文件 {g.files.length ? `(${g.files.length})` : ''}</button>
              <span style={{ fontSize: 11, color: 'var(--text-mid)' }}>{g.files.map((f) => f.name).join('、')}</span>
              <button className="danger" style={{ padding: '2px 8px', fontSize: 12 }} onClick={() => removeGroup(i)}>×</button>
            </div>
          ))}
        </div>

        <div className="field-row">
          <label>交易类型</label>
          <select className="val" value={tradeType} onChange={(e) => setTradeType(e.target.value)}>
            {TRADE_TYPES.map((o) => <option key={o}>{o}</option>)}
          </select>
          <select className="val" value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUSES.map((o) => <option key={o}>{o}</option>)}
          </select>
        </div>

        <Select label="型号类型" value={configType} options={CONFIG_TYPES} onChange={setConfigType} allowEmpty />
        <Select label="厂商" value={cp.brand ?? ''} options={BRANDS} onChange={(v) => setCpField('brand', v)} allowEmpty />
        <Select label="显存规格" value={cp.memory_spec ?? ''} options={MEMORY_SPECS} onChange={(v) => setCpField('memory_spec', v)} allowEmpty />
        <Select label="网卡" value={cp.network ?? ''} options={NETWORKS} onChange={(v) => setCpField('network', v)} allowEmpty />
        <Select label="散热" value={cp.cooling ?? ''} options={COOLINGS} onChange={(v) => setCpField('cooling', v)} allowEmpty />
        <Select label="整机状态" value={cp.condition ?? ''} options={CONDITIONS} onChange={(v) => setCpField('condition', v)} allowEmpty />

        <div className="field-row">
          <label>单价(万元/台)</label>
          <input className="val" type="text" value={price} onChange={(e) => setPrice(e.target.value)} />
          <select style={{ width: 90 }} value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((o) => <option key={o}>{o}</option>)}
          </select>
          <label style={{ width: 'auto' }}>总价</label>
          <span className="mono val" style={{ color: 'var(--accent)' }}>{total != null ? `${total}万${currency}` : '—'}</span>
        </div>
        <Text label="数量(台)" value={quantity} onChange={setQuantity} />
        <Text label="所在地" value={location} onChange={setLocation} />
        <Text label="货方主体" value={seller} onChange={setSeller} />
        <Text label="交易流程" value={tradeFlow} onChange={setTradeFlow} />

        <div className="field-row" style={{ alignItems: 'flex-start' }}>
          <label>备注</label>
          <textarea className="val" style={{ minHeight: 70 }} placeholder="大小合同 / 其他非标约定" value={remark} onChange={(e) => setRemark(e.target.value)} />
        </div>

        <button className="primary" onClick={save} disabled={busy} style={{ marginTop: 14 }}>{busy ? '保存中…' : '保存'}</button>
      </div>
    </div>
  )
}
