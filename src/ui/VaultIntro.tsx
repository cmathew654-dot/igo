import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { hasWebGL2 } from './webgl'

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const easeOutExpo = (t: number) => {
  const x = clamp01(t)
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x)
}
const easeOutBackSoft = (t: number, s = 0.72) => {
  const x = clamp01(t) - 1
  return 1 + (s + 1) * x * x * x + s * x * x
}
const easeOutQuart = (t: number) => 1 - Math.pow(1 - clamp01(t), 4)

/**
 * Staggered, physical Three.js Vault Aperture (3.45s total).
 * Three rings arrive out of phase with distinct inertia & soft overshoot, click locked
 * with an emerald seal detent, hold calmly, and dispose WebGL cleanly on exit.
 */
export default function VaultIntro({ lifting }: { lifting: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const liftRef = useRef(lifting)
  liftRef.current = lifting

  useEffect(() => {
    const host = hostRef.current
    if (!host || !hasWebGL2()) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    } catch {
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setClearColor(0x000000, 0)
    const size = () => {
      const w = host.clientWidth || window.innerWidth
      const h = host.clientHeight || window.innerHeight
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 100)
    camera.position.set(0, 0, 5.6)

    const key = new THREE.DirectionalLight(0xf0f6ff, 3.6)
    key.position.set(3.5, 4.5, 5.5)
    const rim = new THREE.DirectionalLight(0x34d399, 2.3)
    rim.position.set(-4.5, 2.2, 3.5)
    const fill = new THREE.HemisphereLight(0x74b2ff, 0x0d1218, 1.45)
    scene.add(key, rim, fill, new THREE.AmbientLight(0x28323f, 1.1))

    const group = new THREE.Group()
    group.position.y = 0.42

    const geometries: THREE.BufferGeometry[] = []
    const materials: THREE.Material[] = []

    const specs = [
      { r: 1.08, tube: 0.029, color: 0x5d6c82, emissive: 0x10223b, notch: 0x4ea7fc, start: 0.0, dur: 0.78, rot: [1.25, -0.88, 0.52], overshoot: false },
      { r: 0.80, tube: 0.024, color: 0x4a5d75, emissive: 0x112540, notch: 0x60b3ff, start: 0.36, dur: 0.88, rot: [-1.42, 1.08, -0.72], overshoot: true },
      { r: 0.53, tube: 0.021, color: 0x3b6e5a, emissive: 0x0f4d31, notch: 0x6ee7b7, start: 0.74, dur: 0.92, rot: [1.58, 0.86, 1.12], overshoot: true },
    ] as const

    const rings = specs.map((sp) => {
      const geo = new THREE.TorusGeometry(sp.r, sp.tube, 24, 144)
      const mat = new THREE.MeshStandardMaterial({
        color: sp.color,
        metalness: 0.48,
        roughness: 0.27,
        emissive: sp.emissive,
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0,
      })
      const mesh = new THREE.Mesh(geo, mat)
      const nGeo = new THREE.BoxGeometry(0.115, 0.028, 0.056)
      const nMat = new THREE.MeshBasicMaterial({ color: sp.notch, transparent: true, opacity: 0 })
      const notch = new THREE.Mesh(nGeo, nMat)
      notch.position.set(sp.r, 0, 0.022)
      mesh.add(notch)
      geometries.push(geo, nGeo)
      materials.push(mat, nMat)
      group.add(mesh)
      return { mesh, mat, nMat, sp }
    })

    // Central emerald seal ring + inner concentric hairline
    const sealGeo = new THREE.RingGeometry(0.225, 0.26, 72)
    const sealMat = new THREE.MeshBasicMaterial({ color: 0x6ee7b7, transparent: true, opacity: 0 })
    const seal = new THREE.Mesh(sealGeo, sealMat)
    const innerGeo = new THREE.TorusGeometry(0.115, 0.012, 16, 64)
    const innerMat = new THREE.MeshBasicMaterial({ color: 0x6ee7b7, transparent: true, opacity: 0 })
    const inner = new THREE.Mesh(innerGeo, innerMat)
    geometries.push(sealGeo, innerGeo)
    materials.push(sealMat, innerMat)
    group.add(seal, inner)

    scene.add(group)
    host.appendChild(renderer.domElement)
    size()

    const ro = new ResizeObserver(size)
    ro.observe(host)

    let raf = 0
    const t0 = performance.now()
    const tick = (now: number) => {
      const t = (now - t0) / 1000

      // Each ring arrives staggered with distinct timing & damped inertia
      rings.forEach(({ mesh, mat, nMat, sp }) => {
        const raw = (t - sp.start) / sp.dur
        const fade = easeOutQuart((t - sp.start) / 0.28)
        const p = sp.overshoot ? easeOutBackSoft(raw, 0.62) : easeOutExpo(raw)
        const rem = 1 - p
        mesh.rotation.set(sp.rot[0] * rem, sp.rot[1] * rem, sp.rot[2] * rem)
        const s = 0.89 + 0.11 * easeOutExpo(raw)
        mesh.scale.setScalar(s)
        mat.opacity = fade
        nMat.opacity = fade * (t > 1.75 ? Math.max(0.45, 1 - (t - 1.75) * 0.8) : 1)
        const localLock = Math.max(0, 1 - Math.abs(t - (sp.start + sp.dur)) * 4.2)
        mat.emissiveIntensity = 0.32 + localLock * 0.72 + easeOutQuart((t - 1.62) / 0.35) * 0.25
      })

      // Physical detent click once inner ring locks (1.64s -> 1.98s)
      const detentT = clamp01((t - 1.64) / 0.34)
      const detentDip = detentT > 0 && detentT < 1 ? Math.sin(detentT * Math.PI) * 0.028 : 0
      const sealClick = easeOutQuart((t - 1.56) / 0.36)
      sealMat.opacity = sealClick * 0.96
      seal.scale.setScalar(0.86 + sealClick * 0.14)
      innerMat.opacity = easeOutQuart((t - 1.68) / 0.34) * 0.82
      inner.scale.setScalar(0.82 + easeOutQuart((t - 1.68) / 0.34) * 0.18)

      // Subtle living micro-tilt while holding + gentle expansion on lift
      const hold = t > 1.9 ? Math.sin((t - 1.9) * 1.1) * 0.022 : 0
      group.rotation.x = hold
      group.rotation.y = hold * 0.7
      const liftExp = liftRef.current ? easeOutQuart((t - 2.95) / 0.5) * 0.055 : 0
      group.scale.setScalar(1 - detentDip + liftExp)

      renderer.render(scene, camera)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      renderer.forceContextLoss()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  return <div ref={hostRef} className="intro-webgl" aria-hidden="true" />
}
