import { useCallback, useEffect, useState } from 'react'
import { Wordmark } from './Wordmark'
import { prefersReducedMotion } from './labels'

const KEY = 'igo.intro.seen'

/** Plays once per session; `?intro=0` disables it (e2e + screenshots). */
export function shouldPlayIntro(): boolean {
  if (new URLSearchParams(window.location.search).get('intro') === '0') return false
  try {
    return sessionStorage.getItem(KEY) === null
  } catch {
    return true
  }
}

type Phase = 'igo' | 'open' | 'lift'

// Beats (ms): rest 0–500 · capitals separate 500–1300 · n / ood / rder 700 each with 120 pauses → 3640
// · hold 700 → lift 4340 · gone 4940. Matches the --sep/--tail/--gap intro tempo in index.css.
const OPEN_AT = 500
const LIFT_AT = 4340
const DONE_AT = 4940

export function Intro({ onDone }: { onDone: (skipped: boolean) => void }) {
  const [phase, setPhase] = useState<Phase>(prefersReducedMotion() ? 'open' : 'igo')
  // Timeline starts only once the wordmark face is loaded and shown (see Wordmark onReady).
  const [ready, setReady] = useState(false)
  const markReady = useCallback(() => setReady(true), [])

  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, '1')
    } catch {
      /* storage blocked: the intro simply plays again next load */
    }
    // Any key or click skips. Capture phase so the skip key never reaches the workbench shortcuts.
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
    if (!ready) return
    const timers = prefersReducedMotion()
      ? [window.setTimeout(() => onDone(false), 400)]
      : [window.setTimeout(() => setPhase('open'), OPEN_AT), window.setTimeout(() => setPhase('lift'), LIFT_AT), window.setTimeout(() => onDone(false), DONE_AT)]
    return () => timers.forEach(clearTimeout)
  }, [ready, onDone])

  return (
    <div className="intro" data-phase={phase} data-ready={ready} data-testid="intro" aria-hidden="true">
      <div className="intro-mark">
        <Wordmark open={phase !== 'igo'} anchor="center" tempo="intro" className="wm-hero" onReady={markReady} />
        <span className="intro-bar" />
      </div>
    </div>
  )
}
