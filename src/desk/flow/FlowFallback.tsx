import { useMemo, useState } from 'react'
import type { FlowProps } from './types'
import { RING_HEX, SLATE_HEX, TONE_HEX, layout, litSet, useBox } from './layout'
import Labels from './Labels'

// SVG twin of FlowCanvas: shown without WebGL, after context loss, and while the deck chunk loads.
export default function FlowFallback({ graph, filter, selectedId, onSelect, topInset }: FlowProps) {
  const [ref, box] = useBox<HTMLDivElement>()
  const [hoverId, setHoverId] = useState<string | null>(null)
  const lay = useMemo(() => layout(graph, box.w, box.h, filter, topInset), [graph, box.w, box.h, filter, topInset])
  const lit = litSet(lay, hoverId)
  const dim = (id: string) => (lit && !lit.has(id) ? 0.32 : 0.92)

  return (
    <div ref={ref} className="flow-stage">
      {box.w > 0 && (
        <svg className="flow-svg" width={box.w} height={box.h} aria-hidden>
          {lay.links.map(({ link, s, c, t, width }, i) => {
            const d = `M${s[0]} ${s[1]} Q${c[0]} ${c[1]} ${t[0]} ${t[1]}`
            const dur = link.id === 'money' ? '0.9s' : link.id.startsWith('money-') ? '0.78s' : '1.15s'
            return (
              <g
                key={link.id}
                onPointerEnter={() => setHoverId(link.id)}
                onPointerLeave={() => setHoverId(null)}
                onClick={() => onSelect(link.id)}
              >
                {link.id === selectedId && <path d={d} fill="none" stroke={RING_HEX} strokeWidth={width + 6} />}
                <path d={d} fill="none" stroke={TONE_HEX[link.tone]} strokeWidth={width} strokeOpacity={dim(link.id)} />
                <path
                  className="flow-beam"
                  d={d}
                  fill="none"
                  stroke="#f7f8f8"
                  strokeWidth={Math.max(1.5, width * 0.4)}
                  strokeOpacity={0.85}
                  strokeLinecap="round"
                  pathLength={100}
                  strokeDasharray="10 90"
                  style={{ animationDuration: dur, animationDelay: `${-(i * 0.19)}s` }}
                />
                <path d={d} fill="none" stroke="transparent" strokeWidth={Math.max(width, 14)} />
              </g>
            )
          })}
          {lay.nodes.map(({ node, p, faded }) => (
            <g
              key={node.id}
              onPointerEnter={() => setHoverId(node.id)}
              onPointerLeave={() => setHoverId(null)}
              onClick={() => onSelect(node.id)}
            >
              {node.id === selectedId && <circle cx={p[0]} cy={p[1]} r={13} fill="none" stroke={RING_HEX} strokeWidth={2} />}
              <circle
                cx={p[0]}
                cy={p[1]}
                r={node.kind === 'destination' ? 9 : 7}
                fill={TONE_HEX[node.tone]}
                fillOpacity={faded ? 0.32 : lit && !lit.has(node.id) ? 0.6 : 1}
                stroke={SLATE_HEX}
                strokeWidth={3}
              />
            </g>
          ))}
        </svg>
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
