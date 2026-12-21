import { lazy, Suspense, useEffect, useState } from 'react'
import { prefersReducedMotion } from './labels'

const KEY = 'igo.intro.seen'
const VaultIntro = lazy(() => import('./VaultIntro'))

/** Plays once per session. `?intro=0` skips (e2e); `?intro=1` forces replay anytime. */
export function shouldPlayIntro(): boolean {
  const q = new URLSearchParams(window.location.search).get('intro')
  if (q === '0') return false
  if (q === '1') return true
  try {
    return sessionStorage.getItem(KEY) === null
  } catch {
    return true
  }
}

// Staggered Vault Aperture beat sheet (ms):
// 0–1660: outer (+0ms), middle (+360ms), inner (+740ms) rings lock sequentially
// 950: "I · G · O" capitals arrive staggered (75ms apart)
// 1640: Emerald detent click + "n" unfolds
// 1900: "ood" unfolds
// 2160: "rder" unfolds
// 2950: Calm hold ends -> graceful lift onto Operations Overview
// 3450: Unmount + WebGL dispose
const CAPS_AT = 950
const TAIL_1_AT = 1640
const TAIL_2_AT = 1900
const TAIL_3_AT = 2160
const LIFT_AT = 2950
const DONE_AT = 3450

export function Intro({ onDone }: { onDone: (skipped: boolean) => void }) {
  const reduced = prefersReducedMotion()
  const [stage, setStage] = useState(reduced ? 4 : 0)
  const [lifting, setLifting] = useState(false)

  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, '1')
    } catch {
      /* storage blocked */
    }
    const skip = (e: Event) => {
      e.stopPropagation()
      e.preventDefault()
      onDone(true)
    }
    window.addEventListener('keydown', skip, true)
    window.addEventListener('pointerdown', skip, true)
    return () => {
      window.removeEventListener('keydown', skip, true)
      window.removeEventListener('pointerdown', skip, true)
    }
  }, [onDone])

  useEffect(() => {
    if (reduced) {
      const t1 = window.setTimeout(() => setLifting(true), 220)
      const t2 = window.setTimeout(() => onDone(false), 520)
      return () => {
        clearTimeout(t1)
        clearTimeout(t2)
      }
    }
    const timers = [
      window.setTimeout(() => setStage(1), CAPS_AT),
      window.setTimeout(() => setStage(2), TAIL_1_AT),
      window.setTimeout(() => setStage(3), TAIL_2_AT),
      window.setTimeout(() => setStage(4), TAIL_3_AT),
      window.setTimeout(() => setLifting(true), LIFT_AT),
      window.setTimeout(() => onDone(false), DONE_AT),
    ]
    return () => timers.forEach(clearTimeout)
  }, [reduced, onDone])

  // Expose seek hook for visual frame verification in dev builds only
  useEffect(() => {
    if (!import.meta.env.DEV) return
    ;(window as unknown as { __igoIntroStage?: (n: number, l?: boolean) => void }).__igoIntroStage = (n: number, l = false) => {
      setStage(n)
      setLifting(l)
    }
    return () => {
      delete (window as unknown as { __igoIntroStage?: (n: number, l?: boolean) => void }).__igoIntroStage
    }
  }, [])

  return (
    <div className="intro" data-stage={stage} data-phase={lifting ? 'lift' : 'play'} data-testid="intro" aria-hidden="true">
      {!reduced && (
        <Suspense fallback={null}>
          <VaultIntro lifting={lifting} />
        </Suspense>
      )}
      <div className="intro-wm-wrap">
        <div className="intro-wm" aria-label="In Good Order">
          <span className="iwm-word">
            <span className="iwm-cap iwm-c0">I</span>
            <span className="iwm-tail iwm-t1"><span>n</span></span>
          </span>
          <span className="iwm-word">
            <span className="iwm-cap iwm-c1">G</span>
            <span className="iwm-tail iwm-t2"><span>ood</span></span>
          </span>
          <span className="iwm-word">
            <span className="iwm-cap iwm-c2">O</span>
            <span className="iwm-tail iwm-t3"><span>rder</span></span>
          </span>
        </div>
        <span className="intro-rule" />
      </div>
      <span className="intro-skip">Click anywhere or press any key to skip</span>
    </div>
  )
}
