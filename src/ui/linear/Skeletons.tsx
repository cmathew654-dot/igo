/** Blueprint wireframe loading skeletons (1C): outlines draw in, then the real lazy chart replaces them. */
export function HeatmapSkeleton() {
  return (
    <div className="lin-heat-scroll" aria-hidden="true">
      <div className="lin-heat lin-skel-heat">
        {Array.from({ length: 24 }, (_, i) => {
          const r = Math.floor(i / 6)
          const c = i % 6
          return <span key={i} className="lin-skel-cell" style={{ animationDelay: `${(r + c) * 38}ms` }} />
        })}
      </div>
    </div>
  )
}

export function ScatterSkeleton() {
  return (
    <div className="lin-scatter-plot lin-skel-scatter" aria-hidden="true">
      <svg viewBox="0 0 600 220" preserveAspectRatio="none" className="lin-skel-svg">
        <line x1="48" y1="24" x2="584" y2="24" className="lin-skel-axis" style={{ animationDelay: '0ms' }} />
        <line x1="48" y1="84" x2="584" y2="84" className="lin-skel-axis" style={{ animationDelay: '45ms' }} />
        <line x1="48" y1="144" x2="584" y2="144" className="lin-skel-axis lin-skel-dash" style={{ animationDelay: '90ms' }} />
        <line x1="48" y1="196" x2="584" y2="196" className="lin-skel-axis" style={{ animationDelay: '135ms' }} />
        <line x1="48" y1="24" x2="48" y2="196" className="lin-skel-axis" style={{ animationDelay: '60ms' }} />
      </svg>
    </div>
  )
}
