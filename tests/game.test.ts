import test from 'node:test'
import assert from 'node:assert/strict'
import { decode, encode, createLink } from '../src/url.ts'
import { pick, start, pluck } from '../src/game.ts'
import { restore, storage } from '../src/state.ts'

const prizes = [{ t: 'Dinner date' }, { t: '花束 💐 مرحبًا', w: 3 }]
const link = createLink(prizes)
test('Unicode base64url and external v1 links', () => {
  const h = encode(link)
  assert.match(h, /^#p=[A-Za-z0-9_-]+$/)
  assert.deepEqual(decode(h), link)
  const manual = { v: 1 as const, id: 'test', prizes: [{ t: '🌷'.repeat(80) }] }
  assert.deepEqual(decode(encode(manual)), manual)
})
test('rejects broken, changed and invalid links', () => {
  for (const h of [
    '',
    '#p=!',
    '#p=_w',
    encode(link).slice(0, -2),
    encode({ ...link, prizes: [{ t: 'new' }] }),
  ])
    assert.equal(decode(h), null)
  for (const bad of [
    [],
    [{ t: ' ' }],
    [{ t: 'a'.repeat(81) }],
    Array(11).fill({ t: 'a' }),
    [{ t: 'a', w: 0 }],
    [{ t: 'b', w: -1 }],
    [{ t: 'x', w: Infinity }],
  ]) {
    assert.equal(decode(encode({ v: 1, id: 'a', prizes: bad })), null)
  }
})
test('weighted boundaries, implicit unit weight and large weights', () => {
  assert.equal(
    pick(prizes, () => 0.24999),
    0,
  )
  assert.equal(
    pick(prizes, () => 0.25),
    1,
  )
  assert.equal(
    pick([{ t: 'a' }], () => 0.999),
    0,
  )
  assert.equal(
    pick(
      prizes.map((p) => ({ ...p, w: Number.MAX_VALUE })),
      () => 0.61,
    ),
    1,
  )
})
test('original draws preserve duplicate protection, run limit, terminal state and restore', () => {
  let s = start(prizes, () => 0)
  delete s.rule
  assert.equal(s.count, 9)
  assert.equal(start(prizes, () => 0.99999).count, 16)
  for (let i = 0; i < s.count; i++) {
    s = pluck(s, i, () => 1)
    assert.equal(pluck(s, i), s)
    assert.deepEqual(restore(JSON.stringify(s), 2), s)
    assert.equal(s.finished, i === 8)
    assert.equal(s.history[i], i % 4 === 3 ? 'loves me' : 'loves me not')
  }
  assert.equal(pluck(s, 0), s)
})
test('invalid state is discarded', () => {
  const s = pluck(start(prizes), 0)
  for (const bad of [
    { count: 8 },
    { seed: 1.2 },
    { catchFrom: 2 },
    { catchFrom: -1 },
    { mode: undefined, catchFrom: 0 },
    { finished: true },
    { prize: 2 },
    { gone: [30] },
    { gone: [0, 0], history: ['loves me', 'loves me'] },
    { history: [] },
    { history: ['x'] },
  ])
    assert.equal(restore(JSON.stringify({ ...s, ...bad }), 2), null)
  assert.equal(restore('not json', 1), null)
})
test('memory fallback retains the original game when storage is absent', () => {
  const store = storage(link)
  const { state, fresh } = store.load()
  assert.equal(fresh, true)
  const next = pluck(state, 0)
  store.save(next)
  assert.deepEqual(storage(link).load(), { state: next, fresh: false })
})

test('legacy v1 saves retain their draw, order, and seed across a resumed game', () => {
  const legacy = {
    seed: 32145,
    count: 12,
    prize: 1,
    gone: [10, 2, 3],
    history: ['loves me', 'loves me', 'loves me not'],
    finished: false,
  }
  const restored = restore(JSON.stringify(legacy), 2)!
  assert.deepEqual(restored, { ...legacy, mode: 'sweep', bud: [] })
  const next = pluck(restored, 1)
  assert.equal(next.prize, legacy.prize)
  assert.equal(next.seed, legacy.seed)
  assert.deepEqual(next.gone, [...legacy.gone, 1])
  assert.equal(restore(JSON.stringify({ ...legacy, breezeDone: true }), 2)?.breezeDone, true)
})
