import { setWords } from './words'
import { button, clipboard } from './creator'
export function reveal(root: HTMLElement, text: string, instant = false) {
  const page = document.createElement('section')
  page.className = 'reveal'
  if (instant) page.classList.add('instant')
  const content = document.createElement('div')
  const title = document.createElement('h1')
  title.dir = 'auto'
  if (instant) title.textContent = text
  else setWords(title, text)
  const b = button(
    'copy',
    'M8 10q0-2 2-2h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2z M15 5q0-2-2-2H5Q3 3 3 5v8q0 2 2 2',
  )
  const clip = clipboard(b, content, () => fit())
  b.onclick = () => void clip.copy(text)
  const actions = document.createElement('div')
  actions.className = 'prize-actions'
  b.setAttribute('aria-label', 'copy prize')
  actions.append(b)
  content.append(title, actions)
  page.append(content)
  root.append(page)
  title.tabIndex = -1
  title.focus({ preventScroll: true })
  const fit = () => {
    title.style.fontSize = ''
    const fits = () => content.offsetHeight <= page.clientHeight && title.scrollWidth <= title.clientWidth
    if (fits()) return
    let low = 9,
      high = Math.floor(parseFloat(getComputedStyle(title).fontSize))
    while (low < high) {
      const size = Math.ceil((low + high) / 2)
      title.style.fontSize = size + 'px'
      if (fits()) low = size
      else high = size - 1
    }
    title.style.fontSize = low + 'px'
  }
  const observer = new ResizeObserver(fit)
  observer.observe(page)
  fit()
  document.fonts.ready.then(() => {
    if (page.isConnected) fit()
  })
  return () => {
    clip.reset()
    observer.disconnect()
  }
}
