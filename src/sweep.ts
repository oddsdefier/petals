// Screen-space angles, clockwise from the right. Keep this snapshot fixed
// for one stroke while the flower sways, recoils and closes gaps.
export type Bloom = { x: number; y: number; radius: number; angles: number[] }
const turn = Math.PI * 2
const signed = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

export function arc(bloom: Bloom, x: number, y: number) {
  const { radius, angles } = bloom
  let angle = Math.atan2(y - bloom.y, x - bloom.x)
  let active = false
  let inside = true

  return (
    px: number,
    py: number,
    visit: (i: number, dx: number, dy: number) => void,
    begin?: () => void,
  ) => {
    const dx = px - bloom.x,
      dy = py - bloom.y
    const r = Math.hypot(dx, dy) / radius
    const next = Math.atan2(dy, dx)
    const delta = signed(next - angle)
    const valid = r > 0.22 && r < 1.55
    if (!active) {
      // Separate a sideways brush from an ordinary outward pull or thumb wobble.
      const length = Math.hypot(px - x, py - y)
      const across = (py - y) * Math.cos(angle) - (px - x) * Math.sin(angle)
      if (!valid || length < 38 || Math.abs(across) < 0.8 * length || Math.abs(delta) < 0.16) return false
      active = true
      begin?.()
    }
    // Never jump across the center or collect petals while outside the bloom.
    if (inside && valid && Math.abs(delta) < Math.PI / 2 && delta !== 0) {
      const sign = Math.sign(delta)
      const crossed: { i: number; distance: number }[] = []
      for (let i = 0; i < angles.length; i++) {
        const distance = ((angles[i] - angle) * sign + turn) % turn
        if (distance <= Math.abs(delta)) crossed.push({ i, distance })
      }
      crossed.sort((a, b) => a.distance - b.distance)
      for (const { i } of crossed) {
        // The release follows the tangent with a small outward kick.
        const a = angles[i]
        visit(i, 12 * Math.cos(a) - sign * 24 * Math.sin(a), -12 * Math.sin(a) - sign * 24 * Math.cos(a))
      }
    }
    inside = valid
    angle = next
    return true
  }
}
