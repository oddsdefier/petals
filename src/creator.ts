import { ruleFor } from './game'
import { setWords } from './words'
import { characters, createLink, encode } from './url'

export function button(label: string, icon: string) {
  const b = document.createElement('button')
  b.type = 'button'
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', icon)
  svg.append(path)
  const text = document.createElement('span')
  text.textContent = label
  b.append(svg, text)
  return b
}
// Keep focus on the original control and invalidate stale clipboard promises on edit.
export function clipboard(b: HTMLButtonElement, container: HTMLElement, changed = () => {}) {
  const label = b.querySelector('span')!
  const path = b.querySelector('path')!
  const original = label.textContent,
    icon = path.getAttribute('d')!
  const status = document.createElement('span')
  status.className = 'sr-only'
  status.setAttribute('role', 'status')
  container.append(status)
  let timer = 0,
    version = 0,
    busy = false
  function reset() {
    version++
    clearTimeout(timer)
    busy = false
    b.removeAttribute('aria-busy')
    b.removeAttribute('aria-disabled')
    path.setAttribute('d', icon)
    label.textContent = original
    status.textContent = ''
    container.querySelector('textarea')?.remove()
  }
  async function copy(text: string) {
    if (busy) return
    reset()
    busy = true
    const token = version
    const valid = () => token === version && b.isConnected
    b.setAttribute('aria-busy', 'true')
    b.setAttribute('aria-disabled', 'true')
    timer = window.setTimeout(() => (label.textContent = 'copying…'), 220)
    try {
      await navigator.clipboard.writeText(text)
      if (!valid()) return
      clearTimeout(timer)
      b.removeAttribute('aria-busy')
      label.textContent = 'copied'
      path.setAttribute('d', 'M4 12l5 5L20 6')
      status.textContent = original === 'copy link' ? 'link copied' : 'prize copied'
      timer = window.setTimeout(reset, 1500)
    } catch {
      if (!valid()) return
      reset()
      const box = document.createElement('textarea')
      box.setAttribute(
        'aria-label',
        original === 'copy link' ? 'link selected for manual copy' : 'prize selected for manual copy',
      )
      box.dir = original === 'copy link' ? 'ltr' : 'auto'
      box.readOnly = true
      box.spellcheck = false
      box.value = text
      box.onclick = () => box.select()
      box.onkeydown = (e) => {
        if (e.key === 'Escape') {
          reset()
          changed()
          b.focus()
        }
      }
      container.append(box)
      changed()
      box.focus({ preventScroll: true })
      box.select()
      box.setSelectionRange(0, text.length)
      box.scrollTop = 0
      status.textContent = 'selected for manual copy'
    }
  }
  return { copy, reset }
}
export function creator(root: HTMLElement) {
  const form = document.createElement('form')
  form.noValidate = true
  form.autocomplete = 'off'
  const title = document.createElement('h1')
  const note = document.createElement('p')
  note.className = 'gift-rule'
  note.setAttribute('aria-live', 'polite')
  const fields = document.createElement('div')
  fields.className = 'fields'
  const actions = document.createElement('div')
  actions.className = 'actions'
  const add = button('add', 'M12 5v14M5 12h14')
  const share = button(
    'copy link',
    'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 1 0-7-7L12 5M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 1 0 7 7L12 19',
  )
  share.type = 'submit'
  const undo = button('undo removal', 'M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2')
  undo.hidden = true
  undo.className = 'undo'
  actions.append(add, share)
  form.append(title, fields, actions, undo)
  root.append(form)
  const clip = clipboard(share, form)
  const portrait = matchMedia('(max-aspect-ratio: .999/1)')
  const inputs = () => Array.from(fields.querySelectorAll('input'))
  let sequence = 0
  const removed: { index: number; value: string }[] = []
  function resetUndo() {
    removed.length = 0
    undo.hidden = true
  }
  function describe(all = inputs()) {
    const names = all.map((input) => ({ t: input.value.trim() }))
    const same = names.every((p) => p.t) && ruleFor(names) === 'bud'
    const text =
      all.length < 2
        ? ''
        : same
          ? 'matching names give one gift'
          : all.length === 2
            ? 'they choose one of these gifts'
            : 'two gifts appear. they choose one.'
    if (text !== note.textContent) note.textContent = text
  }
  function layout() {
    const all = inputs()
    const n = all.length
    if (portrait.matches) root.append(note)
    else title.after(note)
    describe(all)
    const heading = n === 1 ? 'your prize' : 'your prizes'
    if (heading !== title.textContent) setWords(title, heading)
    all.forEach((input, i) => {
      input.placeholder = n > 1 ? 'prize ' + (i + 1) : portrait.matches ? 'your prize' : 'dinner date'
      input.setAttribute('aria-label', n > 1 ? 'prize ' + (i + 1) : 'prize')
      input.enterKeyHint = i === n - 1 ? 'done' : 'next'
      input.parentElement!.querySelector('button')!.setAttribute('aria-label', 'remove prize ' + (i + 1))
    })
    add.disabled = n >= 10
    add.title = add.disabled ? 'up to 10 prizes' : 'add a prize'
    if (add.disabled) resetUndo()
  }
  function report(input: HTMLInputElement, submit = false) {
    const value = input.value.trim()
    const error = input.parentElement!.querySelector('small')!
    const over = characters(value) - 80
    const message = !value
      ? 'enter a prize'
      : over > 0
        ? 'shorten by ' + over + (over === 1 ? ' character' : ' characters')
        : ''
    if (submit || input.hasAttribute('aria-invalid') || over > 0) {
      if (error.textContent !== message) error.textContent = message
      if (message) {
        input.setAttribute('aria-invalid', 'true')
        input.setAttribute('aria-describedby', error.id)
      } else {
        input.removeAttribute('aria-invalid')
        input.removeAttribute('aria-describedby')
      }
    }
    return !message
  }
  function focus(input: HTMLInputElement) {
    input.focus({ preventScroll: true })
    input.parentElement!.scrollIntoView({ block: 'nearest' })
  }
  function insert(value = '', index = fields.childElementCount) {
    const row = document.createElement('div')
    const input = document.createElement('input')
    input.dir = 'auto'
    input.required = true
    input.autocapitalize = 'off'
    input.value = value
    const error = document.createElement('small')
    error.id = 'error-' + sequence++
    error.setAttribute('aria-live', 'polite')
    input.oninput = (e) => {
      clip.reset()
      describe()
      if (!(e as InputEvent).isComposing && !report(input) && input.hasAttribute('aria-invalid'))
        row.scrollIntoView({ block: 'nearest' })
    }
    input.addEventListener('compositionend', () => report(input))
    input.onkeydown = (e) => {
      if (e.key !== 'Enter' || e.isComposing) return
      e.preventDefault()
      const next = row.nextElementSibling?.querySelector('input')
      if (e.ctrlKey || e.metaKey) form.requestSubmit()
      else if (e.shiftKey && fields.childElementCount < 10) append()
      else if (next && report(input, true)) focus(next)
      else form.requestSubmit()
    }
    input.onpaste = (e) => {
      const lines = e.clipboardData
        ?.getData('text/plain')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
      if (!lines || lines.length < 2 || input.selectionEnd! - input.selectionStart! !== input.value.length)
        return
      if (fields.childElementCount + lines.length - 1 > 10) {
        e.preventDefault()
        const available = 11 - fields.childElementCount
        error.textContent =
          available === 1 ? 'only one prize fits here' : 'paste up to ' + available + ' prizes here'
        input.setAttribute('aria-invalid', 'true')
        input.setAttribute('aria-describedby', error.id)
        return
      }
      e.preventDefault()
      clip.reset()
      input.value = lines[0]
      report(input)
      const position = inputs().indexOf(input)
      let last = input
      for (const [i, line] of lines.slice(1).entries()) last = insert(line, position + i + 1)
      layout()
      focus(last)
    }
    const remove = button('', 'M6 6l12 12M6 18L18 6')
    remove.onclick = () => {
      const index = inputs().indexOf(input)
      if (input.value) {
        removed.push({ index, value: input.value })
        undo.hidden = false
      }
      row.remove()
      clip.reset()
      layout()
      const all = inputs()
      focus(all[Math.min(index, all.length - 1)])
    }
    row.append(input, remove, error)
    fields.insertBefore(row, fields.children[index] ?? null)
    report(input)
    return input
  }
  function append() {
    if (fields.childElementCount >= 10) return
    clip.reset()
    const input = insert()
    layout()
    focus(input)
  }
  undo.onclick = () => {
    const item = removed.pop()
    if (!item) return
    clip.reset()
    const input = insert(item.value, item.index)
    undo.hidden = !removed.length
    layout()
    focus(input)
  }
  add.onclick = append
  insert()
  layout()
  form.onsubmit = (e) => {
    e.preventDefault()
    const all = inputs()
    const invalid = all.filter((input) => !report(input, true))
    if (invalid.length) {
      focus(invalid[0])
      return
    }
    const url = new URL(location.href)
    url.hash = encode(createLink(all.map((i) => ({ t: i.value.trim(), w: 1 }))))
    resetUndo()
    void clip.copy(url.href)
  }
  const viewport = window.visualViewport
  function keyboard() {
    if (!viewport || viewport.scale !== 1) return
    const inset = Math.max(0, innerHeight - viewport.height - viewport.offsetTop)
    root.classList.toggle('typing', innerHeight - viewport.height > 100)
    root.style.setProperty('--keyboard', inset + 'px')
    root.style.setProperty('--visible', viewport.height + 'px')
    fields.querySelector(':focus')?.parentElement?.scrollIntoView({ block: 'nearest' })
  }
  keyboard()
  viewport?.addEventListener('resize', keyboard)
  viewport?.addEventListener('scroll', keyboard)
  portrait.addEventListener('change', layout)
  return () => {
    clip.reset()
    resetUndo()
    viewport?.removeEventListener('resize', keyboard)
    viewport?.removeEventListener('scroll', keyboard)
    portrait.removeEventListener('change', layout)
    root.style.removeProperty('--keyboard')
    root.style.removeProperty('--visible')
  }
}
