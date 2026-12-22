import { useState } from 'react'
import { updateSource } from '../api'
import { BRANDS, CONDITIONS, CONFIG_TYPES, COOLINGS, CURRENCIES, MEMORY_SPECS, NETWORKS, STATUSES, TRADE_TYPES } from '../constants'
import type { ConfigParams, SourceRecord } from '../types'

interface Props {
  source: SourceRecord
  onSaved: () => void
  onClose: () => void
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

  const setCpField = (k: keyof ConfigParams, v: string) => setCp((c) => ({ ...c, [k]: v }))
  const total = price && quantity ? parseFloat(price) * parseInt(quantity) : null

  const save = async () => {
    setBusy(true)
    try {
      await updateSource(source.id, {
        trade_type: tradeType,
        config_type: configType || null,
        status,
        price: price ? parseFloat(price) : null,
        currency,
        quantity: quantity ? parseInt(quantity) : null,
        location: location || null,
        seller_entity: seller || null,
        trade_flow: tradeFlow || null,
        remark: remark || null,
        config_params: Object.keys(cp).length ? cp : null,
        note: '手动编辑',
      })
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
