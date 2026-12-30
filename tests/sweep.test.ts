import assert from 'node:assert/strict'
import test from 'node:test'
import { arrangement, pluck, start } from '../src/game.ts'
import { restore } from '../src/state.ts'
import { arc } from '../src/sweep.ts'

const prizes = [{ t: 'dinner' }, { t: 'movie' }]
test('both directions cross the seam, reverse, and ignore paths through the center or sky', () => {
  for (const sign of [-1, 1]) {
    const swipe = arc(
      { x: 0, y: 0, radius: 100, angles: [0.1 * sign, -0.15 * sign, 0.4 * sign, 2 * sign] },
      100,
      -sign * 30,
    )
    const indices: number[] = []
    const visit = (i: number) => indices.push(i)
    assert.equal(swipe(145, -30 * sign, visit), false)
    assert.equal(swipe(94, 50 * sign, visit), true)
    assert.deepEqual(indices, [1, 0, 2])
    swipe(100, 20 * sign, visit)
    assert.deepEqual(indices, [1, 0, 2, 2])
    swipe(0, 0, visit)
    swipe(-52, 82 * sign, visit)
    swipe(0, 220 * sign, visit)
    swipe(105, 0, visit)
    assert.deepEqual(indices, [1, 0, 2, 2])
  }
})
test('in existing saves only the final petal wins, and the growing bud, draw and order survive each reload', () => {
  for (let seed = 0; seed < 160; seed++) {
    let s = { ...start(prizes, () => 0.75), seed, count: 9 + (seed % 8) }
    delete s.rule
    for (let n = 1; n <= s.count; n++) {
      s = pluck(s, s.count - n, () => 0)
      assert.equal(s.finished, n === s.count)
      assert.equal(s.prize, 1)
      assert.equal(s.bud.length, Math.min(3, Math.floor((4 * n) / s.count)))
      assert.deepEqual(restore(JSON.stringify(s), 2), s)
      const { bud, loose } = arrangement(s)
      assert.equal(new Set([...bud, ...loose]).size, n)
      if (s.finished) assert.ok(loose.includes(0))
    }
  }
})
test('older random rolls, caught petals, and early prize screens survive the switch to swiping', () => {
  const old = {
    seed: 38,
    count: 13,
    prize: 1,
    gone: [4, 3, 6, 1, 8],
    history: ['loves me', 'loves me', 'loves me', 'loves me', 'loves me not'],
    catchFrom: 2,
    mode: 'catch',
    finished: false,
  }
  const migrated = restore(JSON.stringify(old), 2)!
  assert.deepEqual(migrated, { ...old, bud: [6, 1], mode: 'sweep' })
  let game = migrated
  for (let i = 0; i < game.count; i++) {
    game = pluck(game, i)
    assert.deepEqual(restore(JSON.stringify(game), 2), game)
  }
  assert.equal(game.prize, 1)
  assert.equal(game.finished, true)
  const won = { ...old, finished: true, gone: [...old.gone, 2], history: [...old.history, 'loves me'] }
  const finished = restore(JSON.stringify(won), 2)!
  assert.equal(finished.finished, true)
  assert.equal(finished.prize, 1)
  assert.deepEqual(restore(JSON.stringify(finished), 2), finished)
  assert.deepEqual(arrangement(finished).bud, [6, 1, 2])
  assert.equal(arrangement(finished).loose.length, 10)
  for (const invalid of [
    { finished: false },
    { mode: 'unknown' },
    { mode: 'sweep', bud: [1, 1] },
    { mode: 'sweep', bud: [9] },
  ]) {
    assert.equal(restore(JSON.stringify({ ...won, ...invalid }), 2), null)
  }
})
