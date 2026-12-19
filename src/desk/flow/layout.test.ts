import { describe, expect, it } from 'vitest'
import { layout, linkWidth } from './layout'
import type { FlowGraph } from './types'

const g: FlowGraph = {
  nodes: [
    { id: 'a', label: 'A', sub: '', kind: 'client', x: 0, y: 0, tone: 'ok' },
    { id: 'b', label: 'B', sub: '', kind: 'destination', x: 1, y: 0, tone: 'danger' },
    { id: 'c', label: 'C', sub: '', kind: 'delta', x: 2, y: 0, tone: 'warn' },
  ],
  links: [
    { id: 'ab', from: 'a', to: 'b', tone: 'ok', weight: 1, label: '', anomaly: false },
    { id: 'ab2', from: 'a', to: 'b', tone: 'danger', weight: 18.5, label: '', anomaly: true },
  ],
}

describe('flow layout', () => {
  it('clamps width to 2..18 px', () => {
    expect(linkWidth(1)).toBe(2)
    expect(linkWidth(0.2)).toBe(2)
    expect(linkWidth(18.5)).toBeCloseTo(2 + 3 * Math.log2(18.5))
    expect(linkWidth(1e6)).toBe(18)
  })

  it('fits nodes inside the box and bulges parallel links to opposite sides', () => {
    const lay = layout(g, 830, 520, 'all')
    for (const n of lay.nodes) {
      expect(n.p[0]).toBeGreaterThan(0)
      expect(n.p[0]).toBeLessThan(830)
      expect(n.p[1]).toBeGreaterThan(0)
      expect(n.p[1]).toBeLessThan(520)
    }
    const [l1, l2] = lay.links
    expect(l1.peak[1]).toBeLessThan(l1.s[1]) // first bulges up
    expect(l2.peak[1]).toBeGreaterThan(l2.s[1]) // second bulges down
    expect(l1.tilt).toBe(-l2.tilt)

    // a 140 px controls card on top: nodes, column heads and arc apexes all start below it
    const top = layout(g, 830, 900, 'all', 140)
    expect(top.portrait).toBe(false)
    for (const n of top.nodes) expect(n.p[1]).toBeGreaterThanOrEqual(140 + 64)
    for (const l of top.links) expect(l.peak[1]).toBeGreaterThanOrEqual(140 + 40)
  })

  it('anomaly filter hides links and fades orphaned nodes; tall box transposes', () => {
    const lay = layout(g, 390, 600, 'anomalies')
    expect(lay.portrait).toBe(true)
    expect(lay.links.map((l) => l.link.id)).toEqual(['ab2'])
    expect(lay.nodes.find((n) => n.node.id === 'c')!.faded).toBe(true)
    expect(lay.nodes.find((n) => n.node.id === 'a')!.faded).toBe(false)
  })
})
