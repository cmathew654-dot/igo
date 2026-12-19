export type FlowTone = 'danger' | 'warn' | 'ok'

// x,y in an abstract plane; the renderer fits them to its box
export interface FlowNode {
  id: string
  label: string
  sub: string
  kind: 'client' | 'delta' | 'trusted_contact' | 'destination'
  x: number
  y: number
  tone: FlowTone
  stats?: Array<{ k: string; v: string }> // key numbers shown as chips under the label
}

// weight = dollars / trailing median, >= 1
export interface FlowLink {
  id: string
  from: string
  to: string
  tone: FlowTone
  weight: number
  label: string
  anomaly: boolean
}

export interface FlowGraph {
  nodes: FlowNode[]
  links: FlowLink[]
  columns?: string[] // header for each raw x (0, 1, 2…)
}

export type FlowFilter = 'all' | 'anomalies'

export interface FlowProps {
  graph: FlowGraph
  filter: FlowFilter
  selectedId: string | null
  onSelect: (id: string) => void
  topInset?: number // px at the top covered by the floating controls card
}
