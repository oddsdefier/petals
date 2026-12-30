import { button } from './creator'

export function sound(root: HTMLElement) {
  const key = 'petals-muted'
  let muted = false,
    quiet = false,
    failed = false,
    ctx: AudioContext | undefined
  let lastBrush = -Infinity
  let wind: GainNode, tension: GainNode, string: OscillatorNode
  try {
    muted = localStorage.getItem(key) === '1'
  } catch {}
  const speaker = 'M3 9H7L12 5V19L7 15H3Z '
  const toggle = button('', speaker)
  toggle.className = 'mute'
  function label() {
    toggle.setAttribute('aria-label', muted ? 'unmute sound' : 'mute sound')
    toggle
      .querySelector('path')!
      .setAttribute('d', speaker + (muted ? 'M16 10l5 5m0-5-5 5' : 'M16 9q3 3 0 6M19 6q6 6 0 12'))
  }
  label()
  root.append(toggle)
  function gain(node: GainNode, value: number, seconds = 0.08) {
    node.gain.setTargetAtTime(value, node.context.currentTime, seconds)
  }
  function windLevel() {
    if (wind) gain(wind, quiet ? 0.019 : 0.061, 0.48)
  }
  function start(event?: Event) {
    if (event instanceof KeyboardEvent && event.key !== 'Enter' && event.key !== ' ') return
    if (muted || failed || document.hidden || (event && toggle.contains(event.target as Node))) return
    try {
      if (!ctx) {
        ctx = new AudioContext()
        // The wind is low-passed at 490 Hz. Generate it at 8 kHz to keep
        // the first input inexpensive even on a high sample rate device.
        const source = ctx.createBufferSource(),
          rate = 8000
        const buffer = ctx.createBuffer(1, rate * 5, rate),
          samples = buffer.getChannelData(0)
        for (let i = 0; i < samples.length; i++)
          samples[i] =
            (2 * Math.random() - 1) * 0.42 * (0.72 + 0.2 * Math.sin((2 * Math.PI * i) / samples.length))
        source.buffer = buffer
        source.loop = true
        const filter = ctx.createBiquadFilter()
        filter.frequency.value = 490
        wind = ctx.createGain()
        wind.gain.value = 0
        source.connect(filter).connect(wind).connect(ctx.destination)
        windLevel()
        source.start()
        string = ctx.createOscillator()
        tension = ctx.createGain()
        tension.gain.value = 0
        string.connect(tension).connect(ctx.destination)
        string.start()
      }
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    } catch {
      failed = true
      stop()
    }
  }
  function stop() {
    if (ctx) void ctx.close?.().catch(() => {})
    ctx = undefined
  }
  toggle.onclick = () => {
    muted = !muted
    try {
      localStorage.setItem(key, muted ? '1' : '0')
    } catch {}
    label()
    if (muted) stop()
    else start()
  }
  function visibility() {
    if (!ctx) return
    if (document.hidden) void ctx.suspend().catch(stop)
    else start()
  }
  function note(hz: number, duration: number, level: number, bend: number) {
    if (!ctx || muted || document.hidden) return
    try {
      const osc = ctx.createOscillator(),
        env = ctx.createGain(),
        now = ctx.currentTime
      osc.frequency.setValueAtTime(hz, now)
      osc.frequency.exponentialRampToValueAtTime(bend, now + duration * 0.4)
      env.gain.setValueAtTime(0.00001, now)
      env.gain.linearRampToValueAtTime(level, now + duration * 0.054)
      env.gain.exponentialRampToValueAtTime(0.00001, now + duration)
      osc.connect(env).connect(ctx.destination)
      osc.start()
      osc.stop(now + duration)
    } catch {
      failed = true
      stop()
    }
  }
  document.addEventListener('pointerdown', start, true)
  document.addEventListener('keydown', start, true)
  document.addEventListener('visibilitychange', visibility)
  return {
    stretch(progress: number) {
      if (!ctx) return
      gain(tension, progress * 0.024, 0.03)
      string.frequency.setTargetAtTime(155 + progress * 115, ctx.currentTime, 0.04)
    },
    setQuiet(value: boolean) {
      quiet = value
      if (ctx) windLevel()
    },
    pluck(bud = 0, sweeping = false, progress = 0) {
      if (bud) {
        const tone = [0, 392, 493.88, 587.33][bud]
        note(tone * 1.04, 0.65, 0.066, tone)
        note(tone * 2, 0.34, 0.016, tone * 2)
        return
      }
      if (sweeping) {
        const now = performance.now()
        if (now - lastBrush < 48) return
        lastBrush = now
        const pitch = 480 + 210 * progress
        note(pitch, 0.18, 0.038, pitch * 0.69)
        return
      }
      note(590, 0.31, 0.061, 349)
      note(936, 0.16, 0.019, 680)
    },
    prize() {
      for (const hz of [196, 293.66, 392, 493.88]) note(hz, 2.8, 0.037, hz)
    },
    destroy() {
      document.removeEventListener('pointerdown', start, true)
      document.removeEventListener('keydown', start, true)
      document.removeEventListener('visibilitychange', visibility)
      stop()
    },
  }
}
