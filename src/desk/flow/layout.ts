import { useLayoutEffect, useRef, useState } from 'react'
import type { FlowFilter, FlowGraph, FlowLink, FlowNode, FlowTone } from './types'

// Arc/node colours: the shell's --danger / --warn / --ok, ring = --ink, slate = --surface (src/index.css).
export const TONE_HEX: Record<FlowTone, string> = { danger: '#eb5746', warn: '#e5a93b', ok: '#3fbf7f' }
export const RING_HEX = '#eef1f5'
export const SLATE_HEX = '#0e1117'

export const hexRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
]

export const linkWidth = (weight: number) => Math.min(18, Math.max(2, 2 + 3 * Math.log2(Math.max(weight, 1))))

type Pt = [number, number]

export interface LaidNode {
  node: FlowNode
  p: Pt
  faded: boolean
}

export interface LaidLink {
  link: FlowLink
  s: Pt
  t: Pt
  c: Pt // quadratic-bezier control point (SVG)
  peak: Pt // arc apex, where the label sits
  height: number // deck ArcLayer getHeight: apex offset = height * dist / 2
  tilt: number // deck ArcLayer getTilt: +-90 keeps the arc in the screen plane
  width: number
}

export interface Layout {
  portrait: boolean
  inset: number // px reserved at the top for the floating controls card
  columns: Array<{ name: string; x: number; empty: boolean }> // landscape only: header per raw x

  nodes: LaidNode[]
  links: LaidLink[]
}

// Fit abstract coordinates into a w x h pixel box (y down). A wide graph in a tall box is transposed so a
// chain reads top-to-bottom on phones. Landscape: labels under nodes, arcs bulge up. Portrait: labels right of
// nodes, arcs bulge left. `inset` = px at the top covered by the controls card; nothing is placed under it.
export function layout(graph: FlowGraph, w: number, h: number, filter: FlowFilter, inset = 0): Layout {
  const xs = graph.nodes.map((n) => n.x)
  const ys = graph.nodes.map((n) => n.y)
  const ex = xs.length ? Math.max(...xs) - Math.min(...xs) : 0
  const ey = ys.length ? Math.max(...ys) - Math.min(...ys) : 0
  const portrait = h - inset > w * 1.1 && ex > ey
  const raw = (n: FlowNode): Pt => (portrait ? [n.y, n.x] : [n.x, n.y])

  // landscape: t clears the column headers, b keeps destination cards inside the stage; narrow landscape tightens side margins
  const tight = !portrait && w < 860
  const pad = portrait
    ? { l: 44, r: Math.max(214, w * 0.55), t: inset + 36, b: 108 }
    : tight
      ? { l: 82, r: 82, t: inset + 58, b: 152 }
      : { l: 112, r: 120, t: inset + 64, b: 156 }
  const ceiling = inset + (portrait ? 16 : 40) // arc apexes and link labels stay below this line
  const aw = Math.max(0, w - pad.l - pad.r)
  const ah = Math.max(0, h - pad.t - pad.b)
  const pts = graph.nodes.map(raw)
  const minX = Math.min(...pts.map((p) => p[0]))
  const minY = Math.min(...pts.map((p) => p[1]))
  const dx = Math.max(...pts.map((p) => p[0])) - minX
  const dy = Math.max(...pts.map((p) => p[1])) - minY
  // each axis fills its own extent, so the chain uses the panel's height as well as its width
  const kx = dx > 0 ? aw / dx : 0
  const ky = dy > 0 ? ah / dy : 0
  const ox = pad.l + (dx > 0 ? 0 : aw / 2)
  const oy = pad.t + (dy > 0 ? 0 : ah / 2)
  const pos = new Map<string, Pt>()
  graph.nodes.forEach((n, i) => pos.set(n.id, [ox + (pts[i][0] - minX) * kx, oy + (pts[i][1] - minY) * ky]))
  const columns = portrait
    ? []
    : (graph.columns ?? []).map((name, i) => ({ name, x: ox + (i - minX) * kx, empty: !graph.nodes.some((n) => n.x === i) }))

  const visible = graph.links.filter((l) => (filter === 'all' || l.anomaly) && pos.has(l.from) && pos.has(l.to))
  const groups = new Map<string, number>()
  const links: LaidLink[] = visible.map((link) => {
    const s = pos.get(link.from)!
    const t = pos.get(link.to)!
    const key = [link.from, link.to].sort().join('\u0000')
    const idx = groups.get(key) ?? 0
    groups.set(key, idx + 1)
    const vx = t[0] - s[0]
    const vy = t[1] - s[1]
    const dist = Math.hypot(vx, vy) || 1
    // n = left-hand normal of s->t; flip it toward the preferred bulge side, alternate for shared endpoints
    let nx = vy / dist
    let ny = -vx / dist
    const wantFlip = portrait ? nx > 0 : ny > 0
    let side = wantFlip ? -1 : 1
    if (idx % 2 === 1) side = -side
    nx *= side
    ny *= side
    // apex offset capped so long arcs stay inside the padding and below the Trusted Contact card on narrow landscape
    const mx = (s[0] + t[0]) / 2
    const my = (s[1] + t[1]) / 2
    const span = Math.abs(link.from === 'client' && link.to === 'dest' ? 1 : 0)
    let apex = Math.min(((portrait ? 0.3 : 0.5) * dist) / 2, portrait ? 56 : span && tight ? 38 : span ? 96 : 140) * (1 + 0.6 * Math.floor(idx / 2))
    if (ny < 0) apex = Math.min(apex, Math.max(0, (my - ceiling) / -ny))
    const height = (2 * apex) / dist
    return {
      link,
      s,
      t,
      c: [mx + nx * height * dist, my + ny * height * dist],
      peak: [mx + nx * (height * dist) / 2, my + ny * (height * dist) / 2],
      height,
      // ArcLayer with y-down OrthographicView: +90 bulges toward the right-hand normal of s->t on screen.
      tilt: side === 1 ? -90 : 90,
      width: linkWidth(link.weight),
    }
  })

  const linked = new Set(links.flatMap((l) => [l.link.from, l.link.to]))
  return {
    portrait,
    inset,
    columns,
    nodes: graph.nodes.map((node) => ({ node, p: pos.get(node.id)!, faded: !linked.has(node.id) })),
    links,
  }
}

// Items that stay at full strength while `hoverId` is hovered: the item, plus a node's links and neighbours
// or a link's endpoints. null = nothing hovered, everything lit.
export function litSet(lay: Layout, hoverId: string | null): Set<string> | null {
  if (!hoverId) return null
  const lit = new Set([hoverId])
  for (const { link } of lay.links) {
    if (link.id === hoverId || link.from === hoverId || link.to === hoverId) {
      lit.add(link.id).add(link.from).add(link.to)
    }
  }
  return lit
}

export function useBox<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, box] as const
}
