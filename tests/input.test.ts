import test from 'node:test'
import assert from 'node:assert/strict'
import { controls } from '../src/input.ts'
import type { View } from '../src/scene'
import { start, type State } from '../src/game.ts'

// Simulate the browser's pointer samples without needing a GPU or a live animation clock.
function setup(hit: View['hit'] = () => 0, rule?: State['rule']) {
  Object.assign(globalThis, { window: new EventTarget(), document: new EventTarget() })
  const host = {
    style: {},
    clientWidth: 390,
    clientHeight: 844,
    setAttribute() {},
    setPointerCapture() {},
    hasPointerCapture() {
      return false
    },
  } as unknown as HTMLElement
  const state = start([{ t: 'test' }], () => 0)
  state.rule = rule
  const taken: number[] = [],
    speeds: number[] = [],
    held: number[][] = []
  const wiggles: number[] = []
  const view: View = {
    wiggle(i) {
      wiggles.push(i)
    },
    hit,
    hover() {},
    hold(i, x, y) {
      held.push([i, x, y])
    },
    release(_, pluck, speed) {
      if (pluck) speeds.push(speed)
    },
    remove() {},
    destroy() {},
  }
  const control = controls(
    host,
    view,
    () => state,
    (i) => taken.push(i),
  )
  const event = (x = 0, ms = 0, type = 'touch') =>
    ({
      button: 0,
      pointerId: 1,
      pointerType: type,
      width: 20,
      clientX: x,
      clientY: 0,
      timeStamp: ms,
    }) as PointerEvent
  function tap(x = 0, type = 'touch', ms = 50) {
    host.onpointerdown!(event(0, 0, type))
    host.onpointerup!(event(x, ms, type))
  }
  return { host, view, state, taken, speeds, held, control, event, tap, wiggles }
}
test('contact size, diagonal reach, the protected center and the final three petals', () => {
  const crown = setup((x, y) => (x || y ? 1 : null))
  crown.tap()
  assert.deepEqual(crown.taken, [])
  const near = setup((x, y) => (x > 4 && y > 4 ? 1 : undefined))
  near.tap(100)
  assert.deepEqual(near.taken, [1])
  const wide = setup((x) => (x > 9 ? 1 : undefined))
  wide.host.onpointerdown!(Object.assign(wide.event(), { width: 32 }))
  wide.host.onpointerup!(wide.event(100))
  assert.deepEqual(wide.taken, [1])
  const far = setup((x) => (x > 12 ? 8 : undefined))
  far.tap(100)
  assert.deepEqual(far.taken, [])
  far.state.gone = [0, 1, 2, 3, 4, 5]
  far.tap(100)
  assert.deepEqual(far.taken, [8])
})
test('pick the closest ring and favor the strongest overlap in a tie for distance', () => {
  const game = setup((x, y) => (Math.hypot(x, y) > 5 ? 0 : x > 2 ? 1 : x < 0 ? 2 : undefined))
  game.tap(100)
  assert.deepEqual(game.taken, [2])
})
test('a small thumb wobble acts as a centered tap, a deliberate short mouse pull springs back', () => {
  const game = setup()
  game.tap(9, 'mouse')
  assert.deepEqual(game.taken, [])
  game.tap(9)
  assert.deepEqual(game.held.at(-1), [0, 0, 0])
  assert.deepEqual(game.wiggles, [0])
  game.tap(0)
  assert.deepEqual(game.taken, [0])
})
test('a flick transfers more energy than a steady pull and stays bounded', () => {
  const slow = setup(),
    fast = setup()
  slow.tap(96, 'touch', 600)
  fast.tap(96, 'touch', 12)
  assert.ok(slow.speeds[0] > 0 && slow.speeds[0] < fast.speeds[0])
  assert.equal(fast.speeds[0], 1)
})
test('a threshold crossing between frames commits once, even if the pointer doubles back', () => {
  const { host, event, taken } = setup()
  host.onpointerdown!(event())
  host.onpointermove!(
    Object.assign(event(15, 60), { getCoalescedEvents: () => [event(96, 40), event(15, 60)] }),
  )
  host.onpointerup!(event(15, 80))
  assert.deepEqual(taken, [0])
})
test('a pluck in another tab releases a held petal without a second commit', () => {
  const { host, event, state, taken, control } = setup()
  host.onpointerdown!(event())
  state.gone.push(0)
  control.removed([0])
  host.onpointerup!(event(60))
  assert.deepEqual(taken, [])
})
import { traits, distance } from '../src/motion.ts'
test('seeded traits are stable, disjoint and thresholds increase on the last pull', () => {
  for (let seed = 0; seed < 400; seed++) {
    const s = start([{ t: 'date' }], () => 0)
    s.count = 9 + (seed % 8)
    const t = traits(seed, s.count)
    assert.deepEqual(t, traits(seed, s.count))
    assert.ok([1, 2].includes(t.stubborn.length))
    assert.equal(new Set([...t.stubborn, t.spin, t.breeze]).size, t.stubborn.length + 2)
    assert.equal(distance(s, t.spin, t.stubborn), 60)
    assert.equal(distance(s, t.stubborn[0], t.stubborn), 84)
    s.gone = Array.from({ length: s.count - 1 }, (_, i) => i)
    assert.equal(distance(s, s.count - 1, t.stubborn), 90)
  }
})
test('an easy pull, stubborn pull, and final pull each release exactly at the limit', () => {
  const { stubborn, spin } = traits(0, 9)
  for (const [i, d] of [
    [spin, 60],
    [stubborn[0], 84],
    [8, 90],
  ]) {
    const game = setup(() => i)
    if (d === 90) game.state.gone = [0, 1, 2, 3, 4, 5, 6, 7]
    game.tap(d - 1)
    assert.deepEqual(game.taken, [])
    game.tap(d)
    assert.deepEqual(game.taken, [i])
  }
})
test('a quick outward flick earns a short release on any petal', () => {
  const i = traits(0, 9).spin
  for (const [outward, speed, expect] of [
    [true, 20, 1],
    [false, 20, 0],
    [true, 400, 0],
  ] as const) {
    const { host, event, taken, view } = setup(() => i)
    view.outward = () => outward
    host.onpointerdown!(event())
    host.onpointermove!(event(1, 500))
    host.onpointerup!(event(40, 500 + speed))
    assert.equal(taken.length, expect)
  }
})
test('a slow outward pull can finish before hitting the phone bezel', () => {
  const { host, view, taken, event } = setup()
  view.outward = () => true
  host.onpointerdown!(event(345))
  host.onpointermove!(event(370, 150))
  assert.deepEqual(taken, [])
  host.onpointermove!(event(381, 280))
  assert.deepEqual(taken, [0])
  host.onpointerup!(event(389, 290))
  assert.deepEqual(taken, [0])
})

for (const rule of [undefined, 'bud', 'pair'] as const)
  test(
    'a continuous stroke respects the stopping point even with delayed commits in ' + (rule ?? 'legacy'),
    () => {
      const { host, view, event, taken } = setup(undefined, rule)
      view.bloom = () => ({
        x: 100,
        y: 100,
        radius: 100,
        angles: Array.from({ length: 9 }, (_, i) => (2 * Math.PI * i) / 9),
      })
      const sample = (n: number) =>
        Object.assign(event(100 + 100 * Math.cos((n * Math.PI) / 12), 10 * n), {
          clientY: 100 + 100 * Math.sin((n * Math.PI) / 12),
        })
      host.onpointerdown!(sample(0))
      host.onpointermove!(sample(1))
      assert.deepEqual(taken, [])
      for (let i = 2; i <= 48; i++) host.onpointermove!(sample(i))
      host.onpointerup!(sample(48))
      const limit = rule === 'bud' ? 3 : rule === 'pair' ? 7 : 8
      assert.deepEqual(
        taken,
        Array.from({ length: limit }, (_, i) => i),
      )
    },
  )
