import { useEffect, useMemo, useRef, useState } from 'react'
import DeckGL from '@deck.gl/react'
import { OrthographicView } from '@deck.gl/core'
import { ArcLayer, ScatterplotLayer } from '@deck.gl/layers'
import type { FlowProps } from './types'
import type { LaidLink, LaidNode } from './layout'
import { RING_HEX, SLATE_HEX, TONE_HEX, hexRgb, layout, litSet, useBox } from './layout'
import { prefersReducedMotion } from '../../ui/labels'
import Labels from './Labels'

// Exact match to @deck.gl/layers arc-layer-vertex.glsl interpolateFlat (sqrt(r*(1-r)) * d * h).
function arcPoint(l: LaidLink, r: number): [number, number] {
  const dx = l.t[0] - l.s[0]
  const dy = l.t[1] - l.s[1]
  const dist = Math.hypot(dx, dy) || 1
  const z = Math.sqrt(Math.max(0, r * (1 - r))) * dist * l.height
  const sinTilt = Math.sin((l.tilt * Math.PI) / 180)
  const ox = (-dy / dist) * z * sinTilt
  const oy = (dx / dist) * z * sinTilt
  return [l.s[0] + dx * r + ox, l.s[1] + dy * r + oy]
}

const view = new OrthographicView({ id: 'flow' })
const RING = hexRgb(RING_HEX)
const SLATE = hexRgb(SLATE_HEX)

export default function FlowCanvas({ graph, filter, selectedId, onSelect, onLost, topInset }: FlowProps & { onLost: () => void }) {
  const [ref, box] = useBox<HTMLDivElement>()
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [phase, setPhase] = useState(0)
  const rafRef = useRef(0)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const listenerRef = useRef<((e: Event) => void) | null>(null)
  const reduced = prefersReducedMotion()
  const fade = reduced ? undefined : { getSourceColor: 140, getTargetColor: 140, getFillColor: 140 }
  const lay = useMemo(() => layout(graph, box.w, box.h, filter, topInset), [graph, box.w, box.h, filter, topInset])

  useEffect(() => {
    return () => {
      const c = canvasRef.current
      const l = listenerRef.current
      if (c && l) c.removeEventListener('webglcontextlost', l)
      c?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
      canvasRef.current = null
      listenerRef.current = null
    }
  }, [])

  // Lightning-speed packet stream (~0.9s travel per arc). Halted cleanly under prefers-reduced-motion.
  useEffect(() => {
    if (prefersReducedMotion() || lay.links.length === 0) return
    const t0 = performance.now()
    const tick = (now: number) => {
      setPhase((now - t0) / 1000)
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [lay.links.length])

  const packets = useMemo(() => {
    if (prefersReducedMotion()) return []
    return lay.links.flatMap((l, i) => {
      const speed = l.link.id === 'money' ? 1.05 : l.link.id.startsWith('money-') ? 1.2 : 0.85
      return [0, 0.5].map((off) => ({
        pos: arcPoint(l, (phase * speed + off + i * 0.13) % 1),
        radius: Math.max(2.6, Math.min(5, l.width * 0.45)),
        tone: l.link.tone,
      }))
    })
  }, [lay.links, phase])

  const lit = litSet(lay, hoverId)
  const linkColor = (l: LaidLink): [number, number, number, number] => [
    ...hexRgb(TONE_HEX[l.link.tone]),
    lit && !lit.has(l.link.id) ? 80 : 235,
  ]
  const nodeColor = (n: LaidNode): [number, number, number, number] => [
    ...hexRgb(TONE_HEX[n.node.tone]),
    n.faded ? 80 : lit && !lit.has(n.node.id) ? 150 : 255,
  ]
  const triggers = [hoverId, lay]
  const pick = { pickable: true, onHover: (i: { object?: LaidLink | LaidNode }) => setHoverId(i.object ? idOf(i.object) : null), onClick: (i: { object?: LaidLink | LaidNode }) => { if (i.object) onSelect(idOf(i.object)) } }

  const layers = [
    new ArcLayer<LaidLink>({
      id: 'flow-link-ring',
      data: lay.links.filter((l) => l.link.id === selectedId),
      getSourcePosition: (l) => l.s,
      getTargetPosition: (l) => l.t,
      getSourceColor: RING,
      getTargetColor: RING,
      getWidth: (l) => l.width + 6,
      getHeight: (l) => l.height,
      getTilt: (l) => l.tilt,
    }),
    new ArcLayer<LaidLink>({
      id: 'flow-links',
      data: lay.links,
      getSourcePosition: (l) => l.s,
      getTargetPosition: (l) => l.t,
      getSourceColor: linkColor,
      getTargetColor: linkColor,
      getWidth: (l) => l.width,
      getHeight: (l) => l.height,
      getTilt: (l) => l.tilt,
      updateTriggers: { getSourceColor: triggers, getTargetColor: triggers },
      transitions: fade,
      ...pick,
    }),
    new ScatterplotLayer<LaidNode>({
      id: 'flow-node-ring',
      data: lay.nodes.filter((n) => n.node.id === selectedId),
      getPosition: (n) => n.p,
      radiusUnits: 'pixels',
      getRadius: 13,
      stroked: true,
      filled: false,
      lineWidthUnits: 'pixels',
      getLineWidth: 2,
      getLineColor: RING,
    }),
    new ScatterplotLayer<LaidNode>({
      id: 'flow-nodes',
      data: lay.nodes,
      getPosition: (n) => n.p,
      radiusUnits: 'pixels',
      getRadius: (n) => (n.node.kind === 'destination' ? 9 : 7),
      stroked: true,
      lineWidthUnits: 'pixels',
      getLineWidth: 3,
      getLineColor: SLATE,
      getFillColor: nodeColor,
      updateTriggers: { getFillColor: triggers },
      transitions: fade,
      ...pick,
    }),
    new ScatterplotLayer<{ pos: [number, number]; radius: number; tone: LaidLink['link']['tone'] }>({
      id: 'flow-packets',
      data: packets,
      getPosition: (d) => d.pos,
      radiusUnits: 'pixels',
      getRadius: (d) => d.radius,
      getFillColor: [255, 255, 255, 235],
      pickable: false,
    }),
  ]

  return (
    <div ref={ref} className="flow-stage">
      {box.w > 0 && (
        <DeckGL
          views={view}
          viewState={{ target: [box.w / 2, box.h / 2, 0], zoom: 0 }}
          controller={false}
          layers={layers}
          getCursor={({ isHovering }) => (isHovering ? 'pointer' : 'default')}
          onDeviceInitialized={(device) => {
            const canvas = (device as unknown as { canvasContext: { canvas: HTMLCanvasElement } }).canvasContext.canvas
            if (canvasRef.current && listenerRef.current) {
              canvasRef.current.removeEventListener('webglcontextlost', listenerRef.current)
            }
            const listener = (e: Event) => {
              if (!canvas.isConnected) return
              e.preventDefault()
              onLost()
            }
            canvasRef.current = canvas
            listenerRef.current = listener
            canvas.addEventListener('webglcontextlost', listener)
          }}
        />
      )}
      <Labels
        lay={lay}
        width={box.w}
        selectedId={selectedId}
        hoverId={hoverId}
        onHover={setHoverId}
        onSelect={onSelect}
        emptyNote={graph.links.length > 0 && lay.links.length === 0}
      />
    </div>
  )
}

const idOf = (o: LaidLink | LaidNode) => ('link' in o ? o.link.id : o.node.id)
