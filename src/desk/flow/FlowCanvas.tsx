import { useMemo, useState } from 'react'
import DeckGL from '@deck.gl/react'
import { OrthographicView } from '@deck.gl/core'
import { ArcLayer, ScatterplotLayer } from '@deck.gl/layers'
import type { FlowProps } from './types'
import type { LaidLink, LaidNode } from './layout'
import { RING_HEX, SLATE_HEX, TONE_HEX, hexRgb, layout, litSet, useBox } from './layout'
import Labels from './Labels'

const view = new OrthographicView({ id: 'flow' })
const RING = hexRgb(RING_HEX)
const SLATE = hexRgb(SLATE_HEX)
const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const fade = reduceMotion ? undefined : { getSourceColor: 140, getTargetColor: 140, getFillColor: 140 }

export default function FlowCanvas({ graph, filter, selectedId, onSelect, onLost, topInset }: FlowProps & { onLost: () => void }) {
  const [ref, box] = useBox<HTMLDivElement>()
  const [hoverId, setHoverId] = useState<string | null>(null)
  const lay = useMemo(() => layout(graph, box.w, box.h, filter, topInset), [graph, box.w, box.h, filter, topInset])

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
            canvas.addEventListener('webglcontextlost', (e) => {
              e.preventDefault()
              onLost()
            })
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
