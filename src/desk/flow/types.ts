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
}

export type FlowFilter = 'all' | 'anomalies'

export interface FlowProps {
  graph: FlowGraph
  filter: FlowFilter
  selectedId: string | null
  onSelect: (id: string) => void
}
