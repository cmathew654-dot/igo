import type { Layout } from './layout'
import { TONE_HEX, litSet } from './layout'

interface Props {
  lay: Layout
  width: number
  selectedId: string | null
  hoverId: string | null
  onHover: (id: string | null) => void
  onSelect: (id: string) => void
  emptyNote: boolean
}

// HTML labels over either renderer, so text uses the app fonts and every item is a focusable button.
export function FlowLegend() {
  return (
    <dl className="flow-legend" aria-label="Legend">
      {(['danger', 'warn', 'ok'] as const).map((t) => (
        <div key={t}>
          <dt>
            <span className="flow-swatch" style={{ background: TONE_HEX[t] }} aria-hidden />
          </dt>
          <dd>{t}</dd>
        </div>
      ))}
      <div>
        <dt>
          <span className="flow-legend-w" aria-hidden />
        </dt>
        <dd>width = $ / median</dd>
      </div>
    </dl>
  )
}

export default function Labels({ lay, width, selectedId, hoverId, onHover, onSelect, emptyNote }: Props) {
  const lit = litSet(lay, hoverId)
  const cls = (id: string, base: string) =>
    `${base}${id === selectedId ? ' is-selected' : ''}${lit && !lit.has(id) ? ' is-dimmed' : ''}`
  const hoverProps = (id: string) => ({
    onPointerEnter: () => onHover(id),
    onPointerLeave: () => onHover(null),
    onFocus: () => onHover(id),
    onBlur: () => onHover(null),
    onClick: () => onSelect(id),
  })
  return (
    <div className={`flow-labels${lay.portrait ? ' is-portrait' : ''}`}>
      {lay.columns.map((c) => (
        <span key={c.name} className="flow-col-head" data-empty={c.empty} style={{ left: c.x, top: lay.inset + 10 }}>
          {c.name}
          {c.empty && <span className="flow-col-none"> · none on file</span>}
        </span>
      ))}
      {lay.links.map(({ link, peak, s, t }) => (
        <button
          key={link.id}
          type="button"
          data-testid={`flow-link-${link.id}`}
          className={cls(link.id, `flow-link-label${link.anomaly ? ' is-anomaly' : ''}`)}
          style={
            lay.portrait
              ? {
                  left: link.id.startsWith('money') ? Math.max(s[0], t[0]) + 18 : Math.max(s[0], t[0]) + 18,
                  top: link.id === 'money' ? t[1] - 84 : link.id === 'delta-tc' ? peak[1] : peak[1],
                }
              : { left: link.id === 'delta-tc' ? (s[0] + peak[0]) / 2 + 12 : peak[0], top: peak[1] }
          }
          aria-pressed={link.id === selectedId}
          {...hoverProps(link.id)}
        >
          <span className="flow-swatch" style={{ background: TONE_HEX[link.tone] }} aria-hidden />
          {link.label}
        </button>
      ))}
      {lay.nodes.map(({ node, p, faded }) => (
        <button
          key={node.id}
          type="button"
          data-testid={`flow-node-${node.id}`}
          className={cls(node.id, `flow-node-label${faded ? ' is-faded' : ''}`)}
          style={{ left: p[0], top: p[1], maxWidth: lay.portrait ? Math.max(120, width - p[0] - 28) : undefined }}
          aria-pressed={node.id === selectedId}
          {...hoverProps(node.id)}
        >
          <span className="flow-node-name">{node.label}</span>
          <span className="flow-node-sub" title={node.sub}>
            {node.sub}
          </span>
          {node.stats && (
            <span className="flow-node-stats">
              {node.stats.map((st) => (
                <span key={st.k} className="flow-stat">
                  <span className="flow-stat-k">{st.k}</span> {st.v}
                </span>
              ))}
            </span>
          )}
        </button>
      ))}
      {emptyNote && <p className="flow-empty">No anomalous flows in this case.</p>}
    </div>
  )
}
