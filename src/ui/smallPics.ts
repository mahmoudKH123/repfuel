/* The first foods on Add food, drawn small ahead of time with their shadow in them. The full pictures are eight times that
   size and get their shadow as they are drawn, which held up the tab bar's bubble while the list came in. */

/** A picture on a row, and the room round it for its shadow, px (.fa-pic and .fp-small in add.css). */
const SIZE = 52
export const ROOM = 14
const small = new Map<string, string>()

/** The small copy of a picture, if it has been made. */
export const smallPic = (url: string): string | undefined => small.get(url)

async function make(url: string) {
  const picture = new Image()
  picture.src = url
  await picture.decode()
  const z = Math.min(devicePixelRatio, 3), c = document.createElement('canvas'), x = c.getContext('2d')
  if (!x) return
  c.width = c.height = (SIZE + ROOM * 2) * z
  // The same as `filter: drop-shadow(2px 4px 4px var(--drop))` in add.css; a canvas counts its blur double.
  x.shadowColor = 'rgba(0, 0, 0, 0.34)'
  x.shadowOffsetX = 2 * z
  x.shadowOffsetY = 4 * z
  x.shadowBlur = 8 * z
  x.imageSmoothingQuality = 'high'
  const k = (SIZE * z) / Math.max(picture.naturalWidth, picture.naturalHeight)
  const w = picture.naturalWidth * k, h = picture.naturalHeight * k
  x.drawImage(picture, (c.width - w) / 2, (c.height - h) / 2, w, h)
  const blob = await new Promise<Blob | null>((done) => c.toBlob(done))
  if (blob) small.set(url, URL.createObjectURL(blob))
}

/** Makes them one at a time, with a pause in between so nothing else waits. Returns a cancel function. */
export function makeSmall(urls: string[]): () => void {
  let on = true
  void (async () => {
    for (const url of new Set(urls)) {
      if (small.has(url)) continue
      await new Promise((go) => window.setTimeout(go, 40))
      if (!on) return
      await make(url).catch(() => {}) // the full picture is shown instead
    }
  })()
  return () => { on = false }
}
