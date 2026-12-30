// Replace the whole phrase at once so a quick second pluck interrupts the first.
// Keep spaces as text nodes for wrapping, copying and the live region.
export function setWords(element: HTMLElement, text: string) {
  const fragment = document.createDocumentFragment()
  const chunks = text.split(/(\s+)/u)
  const count = Math.ceil(chunks.length / 2)
  const step = Math.min(1, 3 / Math.max(1, count - 1))
  for (const [index, chunk] of chunks.entries()) {
    if (index % 2) {
      fragment.append(chunk)
    } else if (chunk) {
      const word = document.createElement('span')
      word.textContent = chunk
      word.style.setProperty('--beat', String((index / 2) * step))
      fragment.append(word)
    }
  }
  element.replaceChildren(fragment)
}
