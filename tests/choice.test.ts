import test from 'node:test'
import assert from 'node:assert/strict'
import { arrangement, choose, offers, picksLeft, pluck, start, type State } from '../src/game.ts'
import { restore } from '../src/state.ts'

const prizes = [{ t: 'movie' }, { t: 'dinner' }, { t: 'breakfast' }, { t: 'a picnic', w: 3 }]
function play(s: State, first = 0) {
  for (let k = 0; k < s.count && picksLeft(s) > 0; k++) s = pluck(s, (first + k) % s.count, () => 0)
  return s
}
test('a promised gift takes three different picks, even with an unattended first breeze', () => {
  for (const breeze of [false, true]) {
    let s = start([{ t: '花束' }])
    if (breeze) s = pluck(s, 4, Math.random, true)
    assert.equal(s.rule, 'bud')
    assert.equal(picksLeft(s), 3)
    for (let i = 0; i < 3; i++) {
      s = pluck(s, i)
      assert.equal(pluck(s, i), s)
      assert.equal(s.bud.length, i + 1)
      assert.equal(s.finished, i === 2)
      assert.deepEqual(restore(JSON.stringify(s), 1), s)
    }
    assert.equal(s.prize, 0)
    assert.equal(pluck(s, 7), s)
    assert.equal(offers(s, [{ t: '花束' }]), undefined)
    assert.equal(new Set([...s.bud, ...arrangement(s).loose]).size, s.count)
  }
})
test('two different gifts survive refresh, either one can win exactly once', () => {
  for (let seed = 0; seed < 200; seed++) {
    const first = { ...start(prizes, () => 0.7), seed, count: 9 + (seed % 8) }
    const s = play(first)
    assert.equal(s.finished, false)
    assert.equal(s.gone.length, s.count - 2)
    assert.equal(s.bud.length, 3)
    assert.equal(choose(s, prizes, s.gone[0]), s)
    const pair = offers(s, prizes)!
    assert.equal(pair[0].prize, first.prize)
    assert.notEqual(pair[0].prize, pair[1].prize)
    assert.deepEqual(offers(restore(JSON.stringify(s), 4)!, prizes), pair)
    for (const { petal, prize } of pair) {
      assert.ok(!s.gone.includes(petal))
      assert.equal(pluck(s, petal), s)
      const won = choose(s, prizes, petal)
      assert.ok(won.finished)
      assert.equal(won.prize, prize)
      assert.equal(restore(JSON.stringify(won), 4)?.prize, prize)
      for (const opt of pair) assert.equal(choose(won, prizes, opt.petal), won)
      assert.equal(arrangement(won).loose.at(-1), petal)
      assert.equal(new Set([...won.bud, ...arrangement(won).loose]).size, s.count)
    }
  }
})
test('the order of picks can change the second offer with the same original draw', () => {
  const s = start(prizes, () => 0)
  const choices = new Set(Array.from({ length: s.count }, (_, i) => offers(play(s, i), prizes)![1].prize))
  assert.ok(choices.size > 1)
  const heavy = [{ t: 'movie' }, { t: 'dinner', w: Number.MAX_VALUE }, { t: 'day trip' }]
  assert.equal(offers(play(s), heavy)![1].prize, 1)
})
test('equivalent names give one gift and cannot compete against each other', () => {
  const same = [{ t: 'Café au lait' }, { t: ' cafe\u0301  AU LAIT ' }]
  assert.equal(start(same).rule, 'bud')
  const extra = [...same, { t: '🍵' }]
  const s = play(start(extra, () => 0))
  assert.equal(offers(s, extra)![1].prize, 2)
})
test('reject impossible decisions and incomplete gift claims', () => {
  const s = play(start(prizes, () => 0))
  for (const changes of [
    { finished: true },
    { rule: 'other' },
    { rule: 'bud' },
    { bud: s.bud.slice(1) },
    { bud: s.gone.slice(1, 4) },
  ])
    assert.equal(restore(JSON.stringify({ ...s, ...changes }), prizes.length), null)
  const breezy = pluck(pluck(start([{ t: 'dinner' }]), 7, Math.random, true), 0)
  assert.equal(restore(JSON.stringify({ ...breezy, bud: [7] }), 1), null)
  const one = pluck(start([{ t: 'dinner' }]), 0)
  for (const changes of [{ bud: [] }, { finished: true }, { breezeDone: false }])
    assert.equal(restore(JSON.stringify({ ...one, ...changes }), 1), null)
})
