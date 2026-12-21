// Editable MIT icon paths sourced from pqoqubbw/icons (lucide-animated), driven by GSAP DrawSVG
// instead of shipping a second motion runtime.
import { useEffect, useRef } from 'react'
import { gsap, MOTION, shouldAnimate } from './motion'

/** Copy -> Check icon morph (pqoqubbw/icons copy.tsx paths). */
export function CopyMorphIcon({ copied, size = 14 }: { copied: boolean; size?: number }) {
  const checkRef = useRef<SVGPathElement>(null)
  useEffect(() => {
    const el = checkRef.current
    if (!el || !copied || !shouldAnimate()) return
    gsap.fromTo(el, { drawSVG: '0%' }, { drawSVG: '100%', duration: MOTION.std, ease: MOTION.ease })
  }, [copied])
  return (
    <span className="igo-ic-swap" data-copied={copied || undefined} aria-hidden="true" style={{ width: size, height: size }}>
      <svg className="igo-ic-copy" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect height="14" rx="2" ry="2" width="14" x="8" y="8" />
        <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
      </svg>
      <svg className="igo-ic-done" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path ref={checkRef} d="M4 12.5 9.5 18 20 6.5" />
      </svg>
    </span>
  )
}

/** Shield check stroke-draw badge (pqoqubbw/icons shield-check.tsx path). Fires on Approved. */
export function ShieldCheckBadge({ trigger, size = 16 }: { trigger: string | boolean; size?: number }) {
  const checkRef = useRef<SVGPathElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  useEffect(() => {
    if (!trigger || !checkRef.current || !svgRef.current || !shouldAnimate()) return
    gsap.fromTo(svgRef.current, { scale: 0.88, opacity: 0.7 }, { scale: 1, opacity: 1, duration: MOTION.stamp, ease: MOTION.easeStamp })
    gsap.fromTo(checkRef.current, { drawSVG: '0%' }, { drawSVG: '100%', duration: MOTION.stamp, ease: MOTION.ease, delay: 0.04 })
  }, [trigger])
  return (
    <svg ref={svgRef} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path ref={checkRef} d="m9 12 2 2 4-4" />
    </svg>
  )
}

/** Lock vault snap badge (pqoqubbw/icons lock.tsx paths). Fires on active Hold. */
export function LockVaultBadge({ trigger, size = 16 }: { trigger: string | boolean; size?: number }) {
  const svgRef = useRef<SVGSVGElement>(null)
  const shackleRef = useRef<SVGPathElement>(null)
  useEffect(() => {
    if (!trigger || !svgRef.current || !shackleRef.current || !shouldAnimate()) return
    gsap.fromTo(shackleRef.current, { y: -3 }, { y: 0, duration: MOTION.fast, ease: 'power3.in' })
    gsap.fromTo(svgRef.current, { scale: 0.92, rotation: -3 }, { scale: 1, rotation: 0, duration: MOTION.stamp, ease: MOTION.ease })
  }, [trigger])
  return (
    <svg ref={svgRef} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect height="11" rx="2" ry="2" width="18" x="3" y="11" />
      <path ref={shackleRef} d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  )
}
