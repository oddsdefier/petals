import test from 'node:test'
import assert from 'node:assert/strict'
import { Mesh, TubeGeometry } from 'three'
import { flower } from '../src/flower.ts'

test('the stalk stays planted, follows the bloom at its tip and returns without drift', () => {
  const { plant, head, bend } = flower(38, 13)
  const stem = plant.children.find((o) => o instanceof Mesh && o.geometry instanceof TubeGeometry) as Mesh
  const pos = stem.geometry.getAttribute('position')
  const rest = pos.array.slice()
  for (const sway of [-0.15, 0.15, -0.15, 0]) {
    bend(sway, sway)
    assert.equal(head.position.x, sway)
    let checkedBase = false,
      checkedTip = false
    for (let i = 0; i < pos.count; i++) {
      const delta = pos.getX(i) - rest[3 * i]
      if (pos.getY(i) < -4) {
        assert.equal(delta, 0)
        checkedBase = true
      }
      if (Math.abs(pos.getY(i)) < 0.01) {
        assert.ok(Math.abs(delta - sway) < 0.001)
        checkedTip = true
      }
    }
    assert.ok(checkedBase && checkedTip)
  }
  assert.deepEqual(pos.array, rest)
})
