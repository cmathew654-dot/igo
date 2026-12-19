import { useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

const WORDS: Array<[string, string]> = [['I', 'n'], ['G', 'ood'], ['O', 'rder']]
const FONT_CAP_MS = 700

/** Resolves when both wordmark weights of --font-display are loaded, or after the cap. */
export function displayFontReady(): Promise<void> {
  const family = getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim()
  const load = Promise.all([document.fonts.load(`600 64px ${family}`), document.fonts.load(`400 64px ${family}`)]).catch(() => [])
  return Promise.race([load, new Promise((r) => setTimeout(r, FONT_CAP_MS))]).then(() => undefined)
}

/**
 * "IGO" that opens into "In Good Order". Laid out at full width; while compact each capital (and its
 * masked tail) is translated so the three capitals sit together, then transforms + clip-path open it.
 * Only transform and clip-path animate, so the surrounding layout never reflows.
 */
export function Wordmark({
  open,
  anchor,
  tempo = 'hover',
  className = '',
  onReady,
}: {
  onReady?: () => void
  open: boolean
  anchor: 'center' | 'start'
  /** intro ≈ 3.1 s of reveal, payoff ≈ 1.8 s, hover ≈ 0.9 s; always sequential. */
  tempo?: 'intro' | 'payoff' | 'hover'
  className?: string
}) {
  const root = useRef<HTMLSpanElement>(null)
  const [dx, setDx] = useState<number[] | null>(null)
  const [ready, setReady] = useState(false)

  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const measure = () => {
      // offset* ignore transforms, so re-measuring while translated stays correct. A transformed word
      // can itself be the offsetParent, so sum offsets up to the wordmark root.
      const leftIn = (n: HTMLElement) => {
        let x = 0
        for (let e: HTMLElement | null = n; e && e !== el; e = e.offsetParent as HTMLElement | null) x += e.offsetLeft
        return x
      }
      const caps = [...el.querySelectorAll<HTMLElement>('.wm-cap')].map((c) => ({ left: leftIn(c), width: c.offsetWidth }))
      const total = caps.reduce((a, c) => a + c.width, 0)
      const first = caps[0].left
      const last = el.lastElementChild as HTMLElement
      const center = (first + leftIn(last) + last.offsetWidth) / 2
      let x = anchor === 'center' ? center - total / 2 : first
      setDx(caps.map((c) => {
        const d = x - c.left
        x += c.width
        return d
      }))
    }
    measure()
    let live = true
    // Hidden, with transitions off, until the display face is loaded (700 ms cap), so the first visible
    // frame is already the real font and a swap never paints or animates.
    displayFontReady().then(() => {
      if (!live) return
      // commit the real-face offsets before ready flips, or the caps transition from fallback offsets
      flushSync(measure)
      requestAnimationFrame(() => {
        if (!live) return
        setReady(true)
        onReady?.()
      })
    })
    window.addEventListener('resize', measure)
    return () => {
      live = false
      window.removeEventListener('resize', measure)
    }
    // onReady is read once per mount; callers pass a stable callback
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor])

  return (
    <span
      ref={root}
      className={`wm ${className}`}
      data-open={open}
      data-tempo={tempo}
      data-ready={ready}
      aria-label="In Good Order"
      role="img"
    >
      {WORDS.map(([cap, tail], i) => (
        <span key={cap} className="wm-word" style={{ ['--dx' as string]: `${dx?.[i] ?? 0}px`, ['--i' as string]: i }} aria-hidden="true">
          <span className="wm-cap">{cap}</span>
          <span className="wm-tail">
            <span className="wm-tail-in">{tail}</span>
          </span>
        </span>
      ))}
    </span>
  )
}
