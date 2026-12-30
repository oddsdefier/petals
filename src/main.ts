import { sound } from './sound'
import './style.css'
import { traits } from './motion'
import { decode, type Link } from './url'
import { storage } from './state'
import { choose, offers, pluck, picksLeft, type State } from './game'
import { sculpture, reduced, type View } from './scene'
import { fallback } from './fallback'
import { creator } from './creator'
import { reveal } from './reveal'
import { choice } from './choice'
import { controls, hint } from './input'
import { setWords } from './words'

const root = document.querySelector('main')!
let unmount = () => {}
function route() {
  unmount()
  unmount = () => {}
  root.replaceChildren()
  root.className = ''
  const link = location.hash ? decode(location.hash) : null
  if (location.hash && !link) {
    const box = document.createElement('div')
    box.className = 'broken'
    const title = document.createElement('h1')
    title.textContent = 'this link is broken'
    const a = document.createElement('a')
    a.href = '#'
    a.textContent = 'make a link'
    box.append(title, a)
    root.append(box)
    title.tabIndex = -1
    title.focus({ preventScroll: true })
    return
  }
  unmount = mount(link)
}
function mount(link: Link | null) {
  const store = link && storage(link)
  let alive = true,
    view: View | undefined,
    showing = false,
    clean = () => {}
  let input: ReturnType<typeof controls> | undefined
  let chooser: ReturnType<typeof choice> | undefined
  let state: State
  let audio: ReturnType<typeof sound> | undefined
  const stage = document.createElement('div')
  stage.className = 'stage'
  const phrase = document.createElement('p')
  phrase.className = 'phrase'
  phrase.setAttribute('aria-live', 'polite')
  phrase.setAttribute('aria-atomic', 'true')
  let message: Animation | undefined
  function stopInput() {
    input?.destroy()
    input = undefined
    chooser?.destroy()
    chooser = undefined
  }
  function listen() {
    if (!view || !link || state.finished) return
    const options = offers(state, link.prizes)
    if (options) {
      phrase.remove()
      chooser = choice(root, stage, view, options, link.prizes, (i) => take(i, 'claim'), audio?.stretch)
    } else {
      input = controls(
        stage,
        view,
        () => state,
        (i, swept) => take(i, swept ? 'sweep' : 'pull'),
        audio?.stretch,
      )
    }
  }
  function finish(instant = false) {
    if (showing || !alive || !link) return
    showing = true
    if (!instant) audio?.prize()
    message?.cancel()
    stopInput()
    phrase.remove()
    clean = reveal(root, link.prizes[state.prize].t, instant)
  }
  function needsHint() {
    // An unattended breeze can be the first pluck. Keep the instruction
    // available for a player who is only just arriving.
    return (
      !state.gone.length ||
      state.gone.length === state.count - 1 ||
      (state.rule === 'bud' && state.bud.length === 2) ||
      (state.gone.length === 1 && state.breezeDone === false)
    )
  }
  function showHint(animate: boolean) {
    if (!needsHint()) return
    phrase.classList.add('hint')
    phrase.style.removeProperty('--side')
    const words = hint(state, view?.tapToPluck)
    if (animate) setWords(phrase, words)
    else phrase.textContent = words
  }
  function wind() {
    audio?.setQuiet(state.finished || state.count - state.gone.length <= 3)
  }
  let lastWords = -Infinity
  function update(next: State, sweeping = false) {
    if (!alive || showing || state.finished) return
    if (next.seed !== state.seed || next.count !== state.count) {
      route()
      return
    }
    const delta = next.gone.filter((i) => !state.gone.includes(i))
    state = next
    if (next.breezeDone) clearTimeout(breeze)
    if (!delta.length) return
    view?.progress?.(next)
    input?.removed(delta)
    if (chooser && next.finished) chooser.lock(next.gone.at(-1)!)
    wind()
    clearTimeout(breeze)
    const direction = view?.side?.(delta.at(-1)!) ?? 1
    delta.forEach((i, k) =>
      view?.remove(
        i,
        next.finished && k === delta.length - 1,
        next.history[next.history.length - delta.length + k],
      ),
    )
    // One short phrase per beat of a continuous stroke. Keep all results
    // in history, but don't restart the text animation on every input sample.
    const now = performance.now()
    if (next.rule === 'pair' && !next.finished && !picksLeft(next)) {
      message?.cancel()
      stopInput()
      listen()
      return
    }
    const lastPetal = picksLeft(next) === 1 && next.rule !== 'pair'
    if (sweeping && !next.finished && !lastPetal && now - lastWords < 420) return
    lastWords = now
    message?.cancel()
    phrase.classList.remove('hint')
    phrase.replaceChildren()
    const words = next.history.at(-1)!
    if (next.finished) {
      if (document.hidden) finish(true)
      return
    }
    phrase.style.setProperty('--side', String(direction))
    setWords(phrase, words)
    const dx = reduced.matches ? 0 : direction * 9
    const dy = reduced.matches ? 0 : 8
    message = phrase.animate(
      [
        { opacity: 1, translate: '0 0' },
        { opacity: 1, offset: 0.71 },
        { opacity: 0, translate: dx + 'px ' + dy + 'px' },
      ],
      {
        duration: lastPetal ? 650 : 1200,
        easing: 'ease-out',
        fill: 'forwards',
      },
    )
    if (document.hidden) message.pause()
    message.onfinish = (e) => {
      if (e.target !== message || !alive || showing) return
      message.cancel()
      phrase.replaceChildren()
      showHint(true)
    }
  }
  let breeze = 0,
    touched = false
  function schedule() {
    clearTimeout(breeze)
    if (
      !store ||
      !state ||
      touched ||
      state.breezeDone ||
      state.gone.length ||
      document.hidden ||
      reduced.matches
    )
      return
    const i = traits(state.seed, state.count).breeze
    breeze = window.setTimeout(() => {
      view?.wiggle?.(i)
      breeze = window.setTimeout(() => take(i, 'breeze'), 340)
    }, 6000)
  }
  function activity() {
    if (touched || !state) return
    touched = true
    clearTimeout(breeze)
    if (store && !state.breezeDone && !state.gone.length)
      void store.exclusive(() => {
        if (!alive) return
        const prior = store.read() ?? state
        if (!prior.gone.length) store.save({ ...prior, breezeDone: true })
      })
  }
  function take(i: number, action: 'sweep' | 'pull' | 'breeze' | 'claim') {
    const auto = action === 'breeze'
    const sweeping = action === 'sweep'
    if (!store || !link || state.finished) return
    void store.exclusive(() => {
      if (!alive || showing) return
      const prior = store.read() ?? state
      if (
        auto &&
        (touched ||
          prior.breezeDone ||
          prior.gone.length ||
          document.hidden ||
          reduced.matches ||
          prior.count - prior.gone.length <= 4)
      )
        return
      const next = action === 'claim' ? choose(prior, link.prizes, i) : pluck(prior, i, Math.random, auto)
      if (prior !== next) {
        store.save(next)
        audio?.pluck(
          next.bud.length > prior.bud.length ? next.bud.length : 0,
          sweeping,
          next.gone.length / next.count,
        )
        if (!reduced.matches && !document.hidden) {
          try {
            navigator.vibrate?.(10)
          } catch {}
        }
      }
      update(next, sweeping)
    })
  }
  function sync(event?: StorageEvent) {
    if ((event && event.key !== store?.key) || !store || showing || !state) return
    const next = store.read()
    if (next && next.gone.length >= state.gone.length) update(next)
  }
  function visibility() {
    schedule()
    if (document.hidden) {
      if (message?.playState === 'running') message.pause()
    } else {
      sync()
      if (message?.playState === 'paused') message.play()
    }
  }
  function render(fresh: boolean) {
    root.append(stage)
    if (link) {
      audio = sound(root)
      wind()
    }
    let loaded = false
    function simple(opening = false) {
      stopInput()
      view?.destroy()
      view = undefined
      view = fallback(stage, state, !link, () => finish(), opening && !state.gone.length)
      if (state.finished) finish(true)
      else if (link && phrase.isConnected) showHint(false)
      if (loaded) listen()
    }
    try {
      view = sculpture(stage, state, fresh, !link, simple, () => finish())
    } catch {
      simple(fresh)
    }
    if (link) {
      if (state.finished) {
        finish(true)
        return
      }
      loaded = true
      schedule()
      root.append(phrase)
      listen()
      if (input) showHint(fresh)
    } else {
      root.className = 'maker'
      stage.setAttribute('aria-hidden', 'true')
      clean = creator(root)
    }
  }
  if (store) {
    document.addEventListener('pointerdown', activity, true)
    document.addEventListener('keydown', activity, true)
    reduced.addEventListener('change', schedule)
    window.addEventListener('storage', sync)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pageshow', visibility)
    void store.exclusive(() => {
      if (!alive) return
      const loaded = store.load()
      state = loaded.state
      render(loaded.fresh)
    })
  } else {
    state = {
      mode: 'sweep',
      bud: [],
      seed: 38,
      count: 13,
      prize: 0,
      gone: [],
      history: [],
      finished: false,
    }
    render(false)
  }
  return () => {
    alive = false
    clearTimeout(breeze)
    reduced.removeEventListener('change', schedule)
    document.removeEventListener('pointerdown', activity, true)
    document.removeEventListener('keydown', activity, true)
    message?.cancel()
    window.removeEventListener('storage', sync)
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('pageshow', visibility)
    stopInput()
    view?.destroy()
    audio?.destroy()
    clean()
  }
}
window.addEventListener('hashchange', route)
route()
