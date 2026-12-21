// Lightning-speed motion tokens & GSAP setup. Primary: Jakub Krehel (subtle physical polish).
// Secondary: Jhey Tompkins (one-shot decision payoffs). Frequency gate (Emil Kowalski): keyboard switches stay instant.
import gsap from 'gsap'
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin'
import { prefersReducedMotion } from './labels'

gsap.registerPlugin(DrawSVGPlugin)

export { gsap }

export const MOTION = {
  fast: 0.12,
  std: 0.19,
  flip: 0.26,
  stamp: 0.24,
  stagger: 0.028,
  ease: 'power4.out',
  easeSoft: 'power3.out',
  easeStamp: 'back.out(1.4)',
} as const

let lastInputWasKeyboard = false
if (typeof window !== 'undefined') {
  window.addEventListener(
    'keydown',
    (e) => {
      if (!e.metaKey && !e.ctrlKey && !e.altKey) lastInputWasKeyboard = true
    },
    { capture: true, passive: true },
  )
  window.addEventListener(
    'pointerdown',
    () => {
      lastInputWasKeyboard = false
    },
    { capture: true, passive: true },
  )
}

export const shouldAnimate = (skipForKeyboard = false): boolean =>
  !prefersReducedMotion() && !(skipForKeyboard && lastInputWasKeyboard)
