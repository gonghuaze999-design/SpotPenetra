import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createLink, deleteLink, deleteSource, finder, getConfigSheets, getContracts, getRisks, getToken, importChat, listDeals, listLinks, listSources, logout, me, penetra, searchAll, setScope as setApiScope } from './api'
import type { ChatSource, ConfigSheetInfo, ContractInfo, RiskInfo, SearchResults, UserInfo } from './api'
import type { Buyer, Deal, MatchResult, SourceRecord } from './types'
import { CONFIG_TYPES, STATUSES, ownerColor } from './constants'
import Timeline, { type LinkData } from './components/Timeline'
import SourceForm from './components/SourceForm'
import MatchPanel from './components/MatchPanel'
import EditForm from './components/EditForm'
import LineageView from './components/LineageView'
import RisksPanel from './components/RisksPanel'
import ChatImportPanel from './components/ChatImportPanel'
import FileViewer from './components/FileViewer'
import AuthScreen from './components/AuthScreen'
import UsersPanel from './components/UsersPanel'
import BuyersPanel from './components/BuyersPanel'
import DealPanel from './components/DealPanel'

function ConfigLine({ cp }: { cp: SourceRecord['config_params'] }) {
  if (!cp) return null
  const parts = [cp.brand, cp.memory_spec, cp.network, cp.cooling, cp.condition].filter(Boolean)
  return parts.length ? <span className="mono">{parts.join(' · ')}</span> : null
}

export default function App() {
  const [sources, setSources] = useState<SourceRecord[]>([])
  const [links, setLinks] = useState<LinkData[]>([])
  const [deals, setDeals] = useState<Deal[]>([])
  const [showForm, setShowForm] = useState(false)
  const [selected, setSelected] = useState<SourceRecord | null>(null)
  const [editing, setEditing] = useState<SourceRecord | null>(null)
  const [contracts, setContracts] = useState<ContractInfo[]>([])
  const [configSheets, setConfigSheets] = useState<ConfigSheetInfo[]>([])
  const [viewFile, setViewFile] = useState<{ id: string; name: string } | null>(null)
  const [matches, setMatches] = useState<{ title: string; results: MatchResult[]; confirm: boolean; sourceId?: string } | null>(null)
  const [finderQuery, setFinderQuery] = useState('')
  const [filterType, setFilterType] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [filterSeller, setFilterSeller] = useState('')
  const [lineage, setLineage] = useState<SourceRecord | null>(null)
  const [risks, setRisks] = useState<RiskInfo[] | null>(null)
  const [riskMap, setRiskMap] = useState<Record<string, string>>({})
  const [chatSources, setChatSources] = useState<ChatSource[] | null>(null)
  const [authUser, setAuthUser] = useState<UserInfo | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [showUsers, setShowUsers] = useState(false)
  const [showBuyers, setShowBuyers] = useState(false)
  const [showDeals, setShowDeals] = useState(false)
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null)
  const [showSearch, setShowSearch] = useState(false)
  const [buyerFocusId, setBuyerFocusId] = useState<string | null>(null)
  const [dealFocusId, setDealFocusId] = useState<string | null>(null)
  const [scope, setScope] = useState<'self' | 'all'>('self')
  const [showFilters, setShowFilters] = useState(false)
  const [showMore, setShowMore] = useState(false)
  const finderFileRef = useRef<HTMLInputElement>(null)
  const chatFileRef = useRef<HTMLInputElement>(null)

  const refresh = useCallback(async () => {
    const s = await listSources().catch(() => [] as SourceRecord[])
    setSources(s)
    const l = await listLinks().catch(() => [] as LinkData[])
    setLinks(l)
    const d = await listDeals().catch(() => [] as Deal[])
    setDeals(d)
    return s
  }, [])

  const changeScope = (s: 'self' | 'all') => {
    setScope(s)
    setApiScope(s)
  }

  useEffect(() => { if (authUser) refresh() }, [refresh, authUser, scope])

  // 定时自动刷新：让跟单到期（跟进中→已过期）等时间驱动的状态变化自动反映，无需手动刷新页面
  useEffect(() => {
    if (!authUser) return
    const t = setInterval(() => { refresh() }, 60000)
    return () => clearInterval(t)
  }, [authUser, refresh])

  useEffect(() => {
    if (getToken()) {
      me().then(setAuthUser).catch(() => setAuthUser(null)).finally(() => setAuthReady(true))
    } else {
      setAuthReady(true)
    }
    const onLogout = () => setAuthUser(null)
    window.addEventListener('sp-logout', onLogout)
    return () => window.removeEventListener('sp-logout', onLogout)
  }, [])

  useEffect(() => {
    if (!authUser) return
    const order: Record<string, number> = { high: 3, medium: 2, low: 1 }
    getRisks().then((rs) => {
      const m: Record<string, string> = {}
      rs.forEach((r) => { if (!m[r.source_id] || order[r.severity] > order[m[r.source_id]]) m[r.source_id] = r.severity })
      setRiskMap(m)
    }).catch(() => {})
  }, [sources, authUser, scope])

  useEffect(() => {
    if (selected) {
      getContracts(selected.id).then(setContracts).catch(() => setContracts([]))
      getConfigSheets(selected.id).then(setConfigSheets).catch(() => setConfigSheets([]))
    } else {
      setContracts([])
      setConfigSheets([])
    }
  }, [selected])

  const filteredSources = useMemo(() => sources.filter((s) =>
    (!filterType || s.config_type === filterType) &&
    (!filterStatus || s.status === filterStatus) &&
    (!filterSeller || (s.seller_entity ?? '').includes(filterSeller)),
  ), [sources, filterType, filterStatus, filterSeller])

  const runPenetra = async (id: string) => {
    const r = await penetra(id)
    setMatches({ title: 'Penetra · 货源穿透', results: r, confirm: true, sourceId: id })
  }

  const runFinder = async (image?: File) => {
    if (!finderQuery.trim() && !image) return
    const r = await finder(finderQuery, image)
    setMatches({ title: 'Finder · 全局反查', results: r, confirm: false })
  }

  const runSearch = async () => {
    if (!finderQuery.trim()) return
    const r = await searchAll(finderQuery.trim())
    setSearchResults(r)
    setShowSearch(true)
  }

  const openSearchSource = (s: SourceRecord) => { setShowSearch(false); setFinderQuery(''); setSelected(s) }
  const openSearchBuyer = (b: Buyer) => { setShowSearch(false); setFinderQuery(''); setBuyerFocusId(b.id); setShowBuyers(true) }
  const openSearchDeal = (d: Deal) => { setShowSearch(false); setFinderQuery(''); setDealFocusId(d.id); setShowDeals(true) }

  const confirm = async (r: MatchResult, type: string) => {
    if (matches?.sourceId) {
      await createLink(matches.sourceId, r.candidate_id, type, r.overall)
      refresh()
    }
  }

  const viewCandidate = (r: MatchResult) => {
    const s = sources.find((x) => x.id === r.candidate_id)
    if (s) {
      setMatches(null)
      setSelected(s)
    }
  }

  const onEditSaved = async () => {
    const s = await refresh()
    if (selected) {
      const updated = s.find((x) => x.id === selected.id)
      if (updated) setSelected(updated)
    }
    setEditing(null)
  }

  const myLinks = selected ? links.filter((l) => l.source_a_id === selected.id || l.source_b_id === selected.id) : []
  const myDeals = selected ? deals.filter((d) => d.source_id === selected.id) : []
  const selTotal = selected && selected.price && selected.quantity ? selected.price * selected.quantity : null

  if (!authReady) return null
  if (!authUser) return <AuthScreen onAuthed={(u) => setAuthUser(u)} />

  return (
    <>
      <div className="topbar">
        <span className="brand">SpotPenetra</span>
        <span className="spacer" />
        <input ref={finderFileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) runFinder(f); e.target.value = '' }} />
        <input ref={chatFileRef} type="file" accept=".txt,.html,.csv,.json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) setChatSources(await importChat(f)); e.target.value = '' }} />
        <div className="tb-search">
          <input
            type="text"
            placeholder="搜索：货源 / 买家 / 微信名 / 跟单"
            value={finderQuery}
            onChange={(e) => setFinderQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') runSearch() }}
          />
          <button onClick={runSearch}>搜索</button>
          <button title="上传图片反查" onClick={() => finderFileRef.current?.click()}>📷 图查</button>
          <button className="filter-toggle" onClick={() => setShowFilters(v => !v)}>筛选</button>

          {showSearch && searchResults && (
            <div className="search-dropdown">
              {searchResults.sources.length === 0 && searchResults.buyers.length === 0 && searchResults.deals.length === 0 && (
                <div className="muted" style={{ padding: 12, fontSize: 13 }}>无匹配结果</div>
              )}
              {searchResults.sources.length > 0 && (
                <>
                  <div className="sd-head">货源 · {searchResults.sources.length}</div>
                  {searchResults.sources.map((s) => (
                    <button key={s.id} onClick={() => openSearchSource(s)}>
                      <span className="mono">{s.record_no}</span> · {s.config_type ?? ''} · {s.seller_entity ?? ''}
                    </button>
                  ))}
                </>
              )}
              {searchResults.buyers.length > 0 && (
                <>
                  <div className="sd-head">买家 · {searchResults.buyers.length}</div>
                  {searchResults.buyers.map((b) => (
                    <button key={b.id} onClick={() => openSearchBuyer(b)}>
                      {b.name}{b.entity_name ? ` · ${b.entity_name}` : ''}{b.contact_wechat ? ` · 微信 ${b.contact_wechat}` : ''}{b.contact_name ? ` · ${b.contact_name}` : ''}{b.contact_phone ? ` · 📱 ${b.contact_phone}` : ''}
                    </button>
                  ))}
                </>
              )}
              {searchResults.deals.length > 0 && (
                <>
                  <div className="sd-head">跟单 · {searchResults.deals.length}</div>
                  {searchResults.deals.map((d) => (
                    <button key={d.id} onClick={() => openSearchDeal(d)}>
                      <span className="mono">{d.source?.record_no ?? ''}</span> → {d.buyer?.name ?? ''} · {d.status === 'active' ? '进行中' : '已完结'}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
        <button onClick={() => setShowBuyers(true)}>👥 买家</button>
        <button onClick={() => setShowDeals(true)}>📋 跟单</button>
        <div className="more-wrap">
          <button onClick={() => setShowMore(v => !v)}>更多 ▾</button>
          {showMore && (
            <div className="more-menu">
              <span className="more-user mono">{authUser.username}{authUser.role === 'admin' ? ' · 管理员' : ''}</span>
              <button onClick={async () => { setShowMore(false); setRisks(await getRisks()) }}>⚠ 风险预警</button>
              {authUser.role === 'admin' && <button onClick={() => { setShowMore(false); changeScope(scope === 'all' ? 'self' : 'all') }}>数据范围：{scope === 'all' ? '全部数据' : '我的数据'}</button>}
              <button onClick={() => { setShowMore(false); chatFileRef.current?.click() }}>导入聊天</button>
              <button onClick={() => { setShowMore(false); window.open('/manual.html', '_blank') }}>📖 手册</button>
              {authUser.role === 'admin' && <button onClick={() => { setShowMore(false); setShowUsers(true) }}>用户管理</button>}
              <button onClick={async () => { setShowMore(false); await logout(); setAuthUser(null) }}>退出登录</button>
            </div>
          )}
        </div>
        <button className="primary" onClick={() => setShowForm(true)}>+ 新货源</button>
      </div>

      <div className="layout">
        {showFilters && <div className="sidebar-backdrop" onClick={() => setShowFilters(false)} />}
        <aside className={`sidebar ${showFilters ? 'open' : ''}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: 'var(--text-low)', letterSpacing: '.08em' }}>筛选器</div>
            <button className="sidebar-close" onClick={() => setShowFilters(false)}>×</button>
          </div>

          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: 'var(--text-mid)', marginBottom: 4 }}>型号类型</div>
            <select value={filterType} onChange={(e) => setFilterType(e.target.value)} style={{ width: '100%' }}>
              <option value="">全部</option>
              {CONFIG_TYPES.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>

          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: 'var(--text-mid)', marginBottom: 4 }}>状态</div>
            <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} style={{ width: '100%' }}>
              <option value="">全部</option>
              {STATUSES.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>

          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: 'var(--text-mid)', marginBottom: 4 }}>货主关键词</div>
            <input type="text" value={filterSeller} onChange={(e) => setFilterSeller(e.target.value)} style={{ width: '100%' }} placeholder="公司/联系人" />
          </div>

          <div style={{ fontSize: 11, color: 'var(--text-low)', marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--hairline)' }}>
            货源 {sources.length} · 关联 {links.length}
          </div>
        </aside>

        <main className="main">
          <Timeline sources={filteredSources} links={links} selectedId={selected?.id} risks={riskMap} selfId={authUser.id} onSelect={(id) => {
            const s = sources.find((x) => x.id === id)
            if (s) setSelected(s)
          }} />

          {selected && (
            <div className="drawer">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <b className="mono">{selected.record_no}</b>
                <div style={{ display: 'flex', gap: 8 }}>
                  {selected.owner_id === authUser.id && (
                    <>
                      <button onClick={() => setEditing(selected)} style={{ padding: '4px 10px', fontSize: 12 }}>编辑</button>
                      <button className="danger" style={{ padding: '4px 10px', fontSize: 12 }} onClick={async () => {
                        if (window.confirm(`确定删除货源 ${selected.record_no}？此操作不可恢复。`)) {
                          await deleteSource(selected.id)
                          setSelected(null)
                          refresh()
                        }
                      }}>删除</button>
                    </>
                  )}
                  <button className="ghost" onClick={() => setSelected(null)}>×</button>
                </div>
              </div>

              <h3>配置</h3>
              <div className="kv"><span className="k">型号</span><span className="v">{selected.config_type ?? '—'}</span></div>
              <div className="kv"><span className="k">配置</span><span className="v"><ConfigLine cp={selected.config_params} /></span></div>
              <div className="kv"><span className="k">交易类型</span><span className="v">{selected.trade_type}</span></div>
              <div className="kv"><span className="k">价格</span><span className="v">{selected.price != null ? `${selected.price}万${selected.currency ?? ''}/台` : '—'}</span></div>
              <div className="kv"><span className="k">数量</span><span className="v">{selected.quantity ?? '—'}台</span></div>
              <div className="kv"><span className="k">总价</span><span className="v">{selTotal != null ? `${selTotal}万${selected.currency ?? ''}` : '—'}</span></div>
              <div className="kv"><span className="k">所在地</span><span className="v">{selected.location ?? '—'}</span></div>
              <div className="kv"><span className="k">货方主体</span><span className="v">{selected.seller_entity ?? '—'}</span></div>
              <div className="kv"><span className="k">状态</span><span className="v"><span className={`pill pill-${selected.status}`}>{selected.status}</span></span></div>
              <div className="kv">
                <span className="k">录入账户</span>
                <span className="v" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: ownerColor(selected.owner_name), flex: 'none' }} />
                  {selected.owner_name ?? '—'}
                  {selected.owner_id !== authUser.id && <span style={{ color: 'var(--violet)', fontSize: 11 }}>(他人)</span>}
                </span>
              </div>

              {myDeals.length > 0 && (
                <>
                  <h3>已匹配买家（跟单）</h3>
                  {myDeals.map((d) => (
                    <div key={d.id} className="kv">
                      <span className="k" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: d.status === 'active' ? '#34d399' : '#64748b', flex: 'none' }} />
                        {d.buyer?.name ?? d.buyer_id.slice(0, 8)}
                      </span>
                      <span className="v" style={{ color: d.status === 'active' ? 'var(--green)' : 'var(--text-mid)' }}>{d.status === 'active' ? '跟进中' : '已完结'}</span>
                    </div>
                  ))}
                </>
              )}

              {selected.trade_flow && (
                <>
                  <h3>交易流程</h3>
                  <div style={{ fontSize: 13, lineHeight: 1.7 }}>{selected.trade_flow}</div>
                </>
              )}
              {selected.remark && (
                <>
                  <h3>备注 · 大小合同</h3>
                  <div style={{ fontSize: 13, lineHeight: 1.7, color: 'var(--amber)' }}>{selected.remark}</div>
                </>
              )}

              {configSheets.length > 0 && (
                <>
                  <h3>配置单（点击查看）</h3>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {configSheets.map((f) => (
                      <span key={f.id} onClick={() => setViewFile({ id: f.id, name: f.name })} style={{ cursor: 'pointer', fontSize: 11, color: 'var(--text-mid)', padding: '5px 10px', border: '1px solid var(--hairline)', borderRadius: 6 }}>
                        {f.kind === 'pdf' ? '📄' : '🖼'} {f.name}
                      </span>
                    ))}
                  </div>
                </>
              )}

              {contracts.length > 0 && (
                <>
                  <h3>合同模版（点击查看）</h3>
                  {contracts.map((c) => (
                    <div key={c.id} style={{ padding: '4px 0' }}>
                      <div style={{ fontSize: 12, color: 'var(--text-mid)' }}>{c.type}</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                        {c.files.map((f) => (
                          <span key={f.id} onClick={() => setViewFile({ id: f.id, name: f.name })} style={{ cursor: 'pointer', fontSize: 11, color: 'var(--text-mid)', padding: '5px 10px', border: '1px solid var(--hairline)', borderRadius: 6 }}>
                            📄 {f.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </>
              )}

              {myLinks.length > 0 && (
                <>
                  <h3>关联关系（可撤回）</h3>
                  {myLinks.map((l) => {
                    const other = l.source_a_id === selected.id ? l.source_b_id : l.source_a_id
                    const otherRec = sources.find((s) => s.id === other)
                    return (
                      <div key={l.id} className="kv">
                        <span className="k mono">{l.type}</span>
                        <span className="v mono">{otherRec?.record_no ?? other.slice(0, 8)}</span>
                        <button className="danger" style={{ padding: '2px 8px', fontSize: 12 }} onClick={async () => { await deleteLink(l.id); refresh() }}>撤回</button>
                      </div>
                    )
                  })}
                </>
              )}

              <button style={{ width: '100%', marginTop: 16 }} onClick={() => setLineage(selected)}>血缘树</button>
              <button className="primary" style={{ width: '100%', marginTop: 8 }} onClick={() => runPenetra(selected.id)}>Penetra 穿透</button>
            </div>
          )}
        </main>
      </div>

      {showForm && <SourceForm onCreated={refresh} onClose={() => setShowForm(false)} />}
      {editing && <EditForm source={editing} onSaved={onEditSaved} onClose={() => setEditing(null)} />}
      {matches && <MatchPanel title={matches.title} results={matches.results} onConfirm={matches.confirm ? confirm : undefined} onView={viewCandidate} onClose={() => setMatches(null)} />}
      {lineage && <LineageView source={lineage} sources={sources} links={links} onClose={() => setLineage(null)} />}
      {risks && <RisksPanel risks={risks} onClose={() => setRisks(null)} />}
      {chatSources && <ChatImportPanel sources={chatSources} onDone={refresh} onClose={() => setChatSources(null)} />}
      {viewFile && <FileViewer fileId={viewFile.id} name={viewFile.name} onClose={() => setViewFile(null)} />}
      {showUsers && <UsersPanel onClose={() => setShowUsers(false)} />}
      {showBuyers && <BuyersPanel onClose={() => { setShowBuyers(false); setBuyerFocusId(null) }} initialBuyerId={buyerFocusId} />}
      {showDeals && <DealPanel onClose={() => { setShowDeals(false); setDealFocusId(null) }} sources={sources} onChanged={refresh} initialDealId={dealFocusId} />}
    </>
  )
}
