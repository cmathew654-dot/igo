import { Suspense, lazy, useState } from 'react'
import type { FlowProps } from './types'
import { hasWebGL2 } from '../../ui/webgl'
import FlowFallback from './FlowFallback'
import { FlowLegend } from './Labels'
import './flow.css'

const FlowCanvas = lazy(() => import('./FlowCanvas'))

// Once lost, the context stays lost for this session: the SVG renderer takes over until reload.
let sessionLost = false

export default function FlowPanel(props: FlowProps) {
  const [lost, setLost] = useState(sessionLost)
  const svg = lost || !hasWebGL2()
  return (
    <div className="flow-panel" data-testid="flow-panel" data-renderer={svg ? 'svg' : 'webgl'}>
      {svg ? (
        <FlowFallback {...props} />
      ) : (
        <Suspense fallback={<FlowFallback {...props} />}>
          <FlowCanvas
            {...props}
            onLost={() => {
              sessionLost = true
              setLost(true)
            }}
          />
        </Suspense>
      )}
      <FlowLegend />
    </div>
  )
}
