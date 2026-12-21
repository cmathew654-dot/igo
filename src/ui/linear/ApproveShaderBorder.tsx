// Combines @paper-design/shaders-react GrainGradient (Apache-2.0) subtle inner glow with
// Magic UI BorderBeam's exact CSS offset-path perimeter streak (MIT) so it hugs any pill width pixel-perfectly.
import { memo, useEffect, useState } from 'react'
import { GrainGradient } from '@paper-design/shaders-react'
import { prefersReducedMotion } from '../labels'
import { hasWebGL2 } from '../webgl'

const PALETTE = {
  ready: { colors: ['#0f2920', '#27a644', '#4ea7fc'], from: '#34d399', to: '#4ea7fc' },
  released: { colors: ['#0a2417', '#27a644', '#6ee7b7'], from: '#4ade80', to: '#27a644' },
  rejected: { colors: ['#291113', '#eb5757', '#fca5a5'], from: '#f87171', to: '#eb5757' },
} as const

export const ApproveShaderBorder = memo(function ApproveShaderBorder({ status }: { status: 'ready' | 'released' | 'rejected' }) {
  const [ok, setOk] = useState(false)
  useEffect(() => {
    setOk(!prefersReducedMotion() && hasWebGL2())
  }, [])
  const p = PALETTE[status]
  return (
    <>
      {ok && (
        <div className="lin-approve-shader" aria-hidden="true">
          <GrainGradient
            style={{ width: '100%', height: '100%' }}
            colors={[...p.colors]}
            colorBack="#00000000"
            shape="wave"
            softness={0.85}
            intensity={0.22}
            noise={0.35}
            speed={0}
          />
        </div>
      )}
      <div
        className="lin-border-beam"
        aria-hidden="true"
        style={{ ['--beam-from' as string]: p.from, ['--beam-to' as string]: p.to }}
      />
    </>
  )
})
