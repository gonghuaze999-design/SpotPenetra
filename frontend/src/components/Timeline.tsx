import { useEffect, useMemo, useRef, useState } from 'react'
import * as d3 from 'd3'
import type { SourceRecord } from '../types'
import { ownerColor } from '../constants'

export interface LinkData {
  id: string
  source_a_id: string
  source_b_id: string
  type: string
  confidence?: number | null
}

const STATUS_COLOR: Record<string, string> = {
  放货中: '#38bdf8',
  已交易: '#34d399',
  暂停交易: '#fbbf24',
  未知: '#64748b',
}
const TT_SHORT: Record<string, string> = {
  国内现货: '国内',
  香港现货: '香港',
  境外其他地区现货: '境外',
}
const CLUSTER_PALETTE = ['#2dd4bf', '#38bdf8', '#a78bfa', '#fbbf24', '#f472b6', '#fb923c', '#34d399', '#818cf8']

interface Props {
  sources: SourceRecord[]
  links: LinkData[]
  selectedId?: string | null
  risks?: Record<string, string>
  selfId?: string | null
  onSelect: (id: string) => void
}

const fmtDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const dayOf = (s: SourceRecord) => fmtDay(new Date(s.created_at))
const textWidth = (label: string, fontSize: number) => {
  let w = 0
  for (const ch of label) w += ch.charCodeAt(0) > 255 ? fontSize : fontSize * 0.6
  return w
}

export default function Timeline({ sources, links, selectedId, risks, selfId, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const axisRef = useRef<SVGGElement>(null)
  const [size, setSize] = useState({ w: 900, h: 560 })
  const [domain, setDomain] = useState<[Date, Date] | null>(null)
  const [selectedDay, setSelectedDay] = useState<string | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  const fullExtent = useMemo<[Date, Date]>(() => {
    if (!sources.length) return [new Date(Date.now() - 86400000), new Date()]
    const ts = sources.map((s) => new Date(s.created_at).getTime())
    return [new Date(Math.min(...ts) - 86400000), new Date(Math.max(...ts) + 86400000)]
  }, [sources])

  const baseX = useMemo(() => d3.scaleTime().domain(fullExtent).range([8, size.w - 8]), [fullExtent, size.w])

  const dragRef = useRef<{ startX: number; startDomain: [Date, Date] } | null>(null)
  const movedRef = useRef(false)
  const touchRef = useRef<{ mode: 'pan' | 'pinch'; startX: number; startDomain: [Date, Date]; startDist: number } | null>(null)
  const sizeRef = useRef(size)
  const domainRef = useRef(domain)
  const fullExtentRef = useRef(fullExtent)
  useEffect(() => { sizeRef.current = size }, [size])
  useEffect(() => { domainRef.current = domain }, [domain])
  useEffect(() => { fullExtentRef.current = fullExtent }, [fullExtent])

  // 初始视图：今天居中，前后 7 天（只设一次，不随数据变化重置）
  useEffect(() => {
    const now = Date.now()
    setDomain([new Date(now - 7 * 86400000), new Date(now + 7 * 86400000)])
  }, [])

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    const rect = svgRef.current!.getBoundingClientRect()
    const px = e.clientX - rect.left
    const cur = domain ?? fullExtent
    const span = cur[1].getTime() - cur[0].getTime()
    const factor = e.deltaY > 0 ? 1.25 : 0.8
    const newSpan = Math.max(86400000, Math.min(span * factor, 3650 * 86400000))
    const t = Math.max(0, Math.min(1, (px - 8) / Math.max(1, size.w - 16)))
    const center = cur[0].getTime() + t * span
    setDomain([new Date(center - newSpan * t), new Date(center + newSpan * (1 - t))])
  }

  const onMouseDown = (e: React.MouseEvent) => {
    dragRef.current = { startX: e.clientX, startDomain: domain ?? fullExtent }
    movedRef.current = false
  }
  const onMouseMove = (e: React.MouseEvent) => {
    if (!dragRef.current) return
    if (Math.abs(e.clientX - dragRef.current.startX) > 3) movedRef.current = true
    const dx = e.clientX - dragRef.current.startX
    const span = dragRef.current.startDomain[1].getTime() - dragRef.current.startDomain[0].getTime()
    const shift = (-dx / Math.max(1, size.w - 16)) * span
    setDomain([
      new Date(dragRef.current.startDomain[0].getTime() + shift),
      new Date(dragRef.current.startDomain[1].getTime() + shift),
    ])
  }
  const onMouseUp = () => { dragRef.current = null }

  // 移动端原生触摸手势：单指平移 + 双指缩放（原生监听保证 preventDefault 生效）
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const start = (e: TouchEvent) => {
      const d = domainRef.current ?? fullExtentRef.current
      if (e.touches.length === 1) {
        touchRef.current = { mode: 'pan', startX: e.touches[0].clientX, startDomain: d, startDist: 0 }
        movedRef.current = false
      } else if (e.touches.length === 2) {
        const dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
        touchRef.current = { mode: 'pinch', startX: 0, startDomain: d, startDist: dist }
      }
    }
    const move = (e: TouchEvent) => {
      const g = touchRef.current
      if (!g) return
      e.preventDefault()
      const w = Math.max(1, sizeRef.current.w - 16)
      const span = g.startDomain[1].getTime() - g.startDomain[0].getTime()
      if (g.mode === 'pan' && e.touches.length === 1) {
        const dx = e.touches[0].clientX - g.startX
        if (Math.abs(dx) > 3) movedRef.current = true
        const shift = (-dx / w) * span
        setDomain([
          new Date(g.startDomain[0].getTime() + shift),
          new Date(g.startDomain[1].getTime() + shift),
        ])
      } else if (g.mode === 'pinch' && e.touches.length === 2 && g.startDist > 0) {
        const dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
        const ratio = g.startDist / dist
        const newSpan = Math.max(86400000, Math.min(span * ratio, 3650 * 86400000))
        const rect = el.getBoundingClientRect()
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left
        const t = Math.max(0, Math.min(1, (midX - 8) / Math.max(1, sizeRef.current.w - 16)))
        const center = g.startDomain[0].getTime() + t * span
        setDomain([new Date(center - newSpan * t), new Date(center + newSpan * (1 - t))])
      }
    }
    const end = (e: TouchEvent) => {
      if (e.touches.length === 0) touchRef.current = null
    }
    el.addEventListener('touchstart', start, { passive: false })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', end)
    return () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', end)
    }
  }, [])

  const zoomBy = (factor: number) => {
    const cur = domain ?? fullExtent
    const span = cur[1].getTime() - cur[0].getTime()
    const newSpan = Math.max(86400000, Math.min(span * factor, 3650 * 86400000))
    const center = (cur[0].getTime() + cur[1].getTime()) / 2
    setDomain([new Date(center - newSpan / 2), new Date(center + newSpan / 2)])
  }

  const x = useMemo(
    () => d3.scaleTime().domain(domain ?? fullExtent).range([8, size.w - 8]),
    [domain, fullExtent, size.w],
  )

  const clusters = useMemo(() => {
    const parent: Record<string, string> = {}
    const find = (a: string): string => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a] } return a }
    const union = (a: string, b: string) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra }
    sources.forEach((s) => { parent[s.id] = s.id })
    links.forEach((l) => {
      if (parent[l.source_a_id] == null) parent[l.source_a_id] = l.source_a_id
      if (parent[l.source_b_id] == null) parent[l.source_b_id] = l.source_b_id
      union(l.source_a_id, l.source_b_id)
    })
    const roots = [...new Set(sources.map((s) => find(s.id)))]
    const colorMap: Record<string, string> = {}
    roots.forEach((r, i) => { colorMap[r] = CLUSTER_PALETTE[i % CLUSTER_PALETTE.length] })
    const nodeColor: Record<string, string> = {}
    sources.forEach((s) => { nodeColor[s.id] = colorMap[find(s.id)] })
    return { nodeColor, rootOf: (id: string) => find(id) }
  }, [sources, links])

  const otherOwners = useMemo(() => {
    if (!selfId) return [] as string[]
    const set = new Set<string>()
    sources.forEach((s) => { if (s.owner_id && s.owner_id !== selfId && s.owner_name) set.add(s.owner_name) })
    return [...set]
  }, [sources, selfId])

  // 几何
  const topPad = 46
  const densityH = 46
  const densityTop = size.h - 20 - 8 - densityH
  const nodeTop = topPad
  const nodeBottom = densityTop - 12
  const baselineY = nodeTop + Math.min((nodeBottom - nodeTop) * 0.4, 220)

  // 按天分组，天内按时间排序
  const dayColumns = useMemo(() => {
    const m = new Map<string, SourceRecord[]>()
    sources.forEach((s) => {
      const d = dayOf(s)
      if (!m.has(d)) m.set(d, [])
      m.get(d)!.push(s)
    })
    return [...m.entries()]
      .map(([d, list]) => ({ d, list: [...list].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()) }))
      .sort((a, b) => a.d.localeCompare(b.d))
  }, [sources])

  const nodeById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources])

  // 卡片几何
  const P_H = 30, P_W = 150, C_H = 24, C_W = 128, INDENT = 16, GAP = 8
  const childY = (i: number) => baselineY + P_H / 2 + GAP + i * (C_H + GAP) + C_H / 2
  const yOf = (s: SourceRecord) => {
    const d = dayOf(s)
    const col = dayColumns.find((c) => c.d === d)
    if (!col) return baselineY
    const i = col.list.findIndex((x) => x.id === s.id)
    return i <= 0 ? baselineY : childY(i - 1)
  }

  const density = useMemo(() => {
    const byDay = new Map<string, number>()
    sources.forEach((s) => {
      const d = dayOf(s)
      byDay.set(d, (byDay.get(d) ?? 0) + 1)
    })
    const max = Math.max(1, ...byDay.values())
    return Array.from(byDay.entries()).map(([d, n]) => ({ d: new Date(d), n, max }))
  }, [sources])

  useEffect(() => {
    const g = d3.select(axisRef.current as SVGGElement)
    g.selectAll('*').remove()
    g.call(d3.axisBottom(x).tickFormat(d3.timeFormat('%m-%d') as any).ticks(8).tickSize(5) as any)
      .attr('color', '#3a4a60')
      .style('font-family', 'JetBrains Mono, monospace')
      .style('font-size', '11px')
  }, [x])

  const todayX = x(new Date())

  const clickDate = (clientX: number) => {
    const rect = svgRef.current!.getBoundingClientRect()
    return fmtDay(x.invert(clientX - rect.left))
  }

  const labelOf = (s: SourceRecord) => `${TT_SHORT[s.trade_type] ?? s.trade_type} · ${s.quantity ?? '-'}台 · ${s.price != null ? s.price + '万' : '-'}`

  return (
    <div ref={containerRef} style={{ width: '100%', height: '100%', cursor: 'grab' }}>
      <svg ref={svgRef} width={size.w} height={size.h} style={{ touchAction: 'none' }} onClick={(e) => { if (!movedRef.current) setSelectedDay(clickDate(e.clientX)) }} onWheel={onWheel} onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp} onMouseLeave={onMouseUp}>
        <defs>
          <linearGradient id="densityGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.06" />
          </linearGradient>
          <linearGradient id="todayGlow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0" />
          </linearGradient>
        </defs>

        {x.ticks(12).map((t, i) => (
          <line key={i} x1={x(t)} x2={x(t)} y1={nodeTop} y2={densityTop} stroke="#0e1420" strokeWidth={1} />
        ))}

        {density.map(({ d, n, max }) => {
          const bh = (n / max) * densityH * 0.72
          return <rect key={d.toISOString()} x={x(d) - 3.5} y={densityTop + densityH - bh} width={7} height={bh} rx={2} fill="url(#densityGrad)" opacity={0.75} />
        })}

        {/* 选中日高亮带 */}
        {selectedDay && (
          <rect
            x={x(new Date(selectedDay + 'T00:00:00')) - 3}
            y={nodeTop}
            width={Math.max(14, x(new Date(selectedDay + 'T23:59:59')) - x(new Date(selectedDay + 'T00:00:00')) + 6)}
            height={nodeBottom - nodeTop}
            fill="#2dd4bf"
            opacity={0.07}
            rx={4}
          />
        )}

        {/* 今日线 */}
        <rect x={todayX - 3} y={nodeTop} width={6} height={densityTop - nodeTop} fill="url(#todayGlow)" />
        <line x1={todayX} x2={todayX} y1={nodeTop} y2={densityTop} stroke="#2dd4bf" strokeWidth={1} opacity={0.5} />
        <g transform={`translate(${todayX}, ${nodeTop - 4})`}>
          <rect x={-20} y={-12} width={40} height={18} rx={9} fill="#0f1b24" stroke="#1d5a52" strokeWidth={1} />
          <text x={0} y={1} textAnchor="middle" fill="#2dd4bf" fontSize={10} fontFamily="JetBrains Mono, monospace">今日</text>
        </g>

        {/* 血缘河连线 */}
        {links.map((l) => {
          const a = nodeById.get(l.source_a_id)
          const b = nodeById.get(l.source_b_id)
          if (!a || !b) return null
          const color = clusters.nodeColor[a.id] ?? '#2dd4bf'
          const xa = x(new Date(dayOf(a) + 'T00:00:00'))
          const xb = x(new Date(dayOf(b) + 'T00:00:00'))
          const ya = yOf(a)
          const yb = yOf(b)
          const mx = (xa + xb) / 2
          return <path key={l.id} d={`M ${xa} ${ya} C ${mx} ${ya}, ${mx} ${yb}, ${xb} ${yb}`} fill="none" stroke={color} strokeWidth={1.8} opacity={0.55} />
        })}

        {/* 每天一列：主货源 + 子货源 */}
        {dayColumns.map(({ d, list }) => {
          const xp = x(new Date(d + 'T00:00:00'))
          return (
            <g key={d}>
              {list.map((s, i) => {
                const primary = i === 0
                const fontSize = primary ? 12.5 : 10.5
                const w = Math.max(primary ? 96 : 72, textWidth(labelOf(s), fontSize) + 22)
                const h = primary ? P_H : C_H
                const cx = xp + (primary ? 0 : INDENT)
                const cy = primary ? baselineY : childY(i - 1)
                const sc = STATUS_COLOR[s.status] ?? '#64748b'
                const isSel = selectedId === s.id || selectedDay === d
                const riskSev = risks?.[s.id]
                return (
                  <g key={s.id} onClick={(e) => { e.stopPropagation(); setSelectedDay(null); onSelect(s.id) }} style={{ cursor: 'pointer' }}>
                    {clusters.nodeColor[s.id] && <circle cx={cx + w / 2 - 6} cy={cy - h / 2 - 2} r={3} fill={clusters.nodeColor[s.id]} opacity={0.9} />}
                    {riskSev && <circle cx={cx - w / 2 + 5} cy={cy - h / 2 + 5} r={3.5} fill={riskSev === 'high' ? '#f87171' : riskSev === 'medium' ? '#fbbf24' : '#64748b'} />}
                    {selfId && s.owner_id && s.owner_id !== selfId && <circle cx={cx + w / 2 - 5} cy={cy - h / 2 + 5} r={3.5} fill={ownerColor(s.owner_name)} />}
                    <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={6} fill={isSel && primary ? '#13232a' : '#0e1622'} fillOpacity={0.94} stroke={isSel ? '#2dd4bf' : '#1d2a3a'} strokeWidth={1} />
                    <rect x={cx - w / 2} y={cy - h / 2} width={3.5} height={h} rx={1.75} fill={sc} />
                    <rect x={cx - w / 2 + 3.5} y={cy - h / 2} width={w - 3.5} height={h} rx={4} fill={sc} opacity={primary ? 0.07 : 0.04} />
                    <text x={cx - w / 2 + 10} y={cy + (primary ? 4.5 : 4)} fill={primary ? '#eef3f8' : '#c4cedb'} fontSize={fontSize} fontWeight={primary ? 600 : 400} fontFamily="JetBrains Mono, monospace">{labelOf(s)}</text>
                  </g>
                )
              })}
            </g>
          )
        })}

        <line x1={8} x2={size.w - 8} y1={densityTop} y2={densityTop} stroke="#1c2735" strokeWidth={1} />
        <g ref={axisRef} transform={`translate(0,${densityTop + 6})`} />
      </svg>

      <div style={{ position: 'absolute', top: 10, left: 16, display: 'flex', alignItems: 'center', gap: 14, pointerEvents: 'none' }}>
        <span className="mono" style={{ fontSize: 12, color: 'var(--text-mid)' }}>
          {domain ? `${d3.timeFormat('%Y-%m-%d')(domain[0])} — ${d3.timeFormat('%Y-%m-%d')(domain[1])}` : ''}
          {selectedDay ? `  ·  ${selectedDay}` : ''}
        </span>
        {Object.entries(STATUS_COLOR).map(([k, c]) => (
          <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--text-mid)' }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: c, boxShadow: `0 0 6px ${c}66` }} />
            {k}
          </span>
        ))}
        {otherOwners.map((name) => (
          <span key={name} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--text-mid)' }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: ownerColor(name), boxShadow: `0 0 6px ${ownerColor(name)}66` }} />
            {name}
          </span>
        ))}
      </div>

      {/* 缩放 + 重置视图 */}
      <div style={{ position: 'absolute', top: 10, right: 14, display: 'flex', gap: 6 }}>
        <button style={{ padding: '3px 11px', fontSize: 15, lineHeight: 1, background: 'var(--surface)', border: '1px solid var(--hairline)', borderRadius: 6, color: 'var(--text-hi)', cursor: 'pointer' }} onClick={() => zoomBy(0.7)}>−</button>
        <button style={{ padding: '3px 11px', fontSize: 15, lineHeight: 1, background: 'var(--surface)', border: '1px solid var(--hairline)', borderRadius: 6, color: 'var(--text-hi)', cursor: 'pointer' }} onClick={() => zoomBy(1.4)}>＋</button>
        <button style={{ padding: '3px 12px', fontSize: 12, background: 'var(--surface)', border: '1px solid var(--hairline)', borderRadius: 6, color: 'var(--text-hi)', cursor: 'pointer' }} onClick={() => { const now = Date.now(); setDomain([new Date(now - 7 * 86400000), new Date(now + 7 * 86400000)]) }}>重置视图</button>
      </div>

      {/* mini-map 缩略导航 */}
      <div
        style={{ position: 'absolute', bottom: 3, left: 10, right: 10, height: 22, cursor: 'pointer' }}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          const p = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
          const total = fullExtent[1].getTime() - fullExtent[0].getTime()
          const span = domain ? domain[1].getTime() - domain[0].getTime() : total
          const center = fullExtent[0].getTime() + p * total
          setDomain([new Date(center - span / 2), new Date(center + span / 2)])
        }}
      >
        <div style={{ position: 'absolute', top: 10, left: 0, right: 0, height: 2, background: '#1c2735', borderRadius: 1 }} />
        {domain && (() => {
          const total = fullExtent[1].getTime() - fullExtent[0].getTime()
          const left = ((domain[0].getTime() - fullExtent[0].getTime()) / total) * 100
          const width = ((domain[1].getTime() - domain[0].getTime()) / total) * 100
          return <div style={{ position: 'absolute', top: 4, left: `${left}%`, width: `${width}%`, height: 14, background: 'rgba(45,212,191,0.14)', border: '1px solid rgba(45,212,191,0.4)', borderRadius: 3, pointerEvents: 'none' }} />
        })()}
      </div>
    </div>
  )
}
