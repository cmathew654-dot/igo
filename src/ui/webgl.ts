let cached: boolean | undefined

/** Cached WebGL2 probe that immediately releases its temporary probe context. */
export function hasWebGL2(): boolean {
  if (cached !== undefined) return cached
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    cached = !!gl
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    cached = false
  }
  return cached
}
