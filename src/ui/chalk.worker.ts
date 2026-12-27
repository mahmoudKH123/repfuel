/* Unpacks the launch film's chalk (public/smoke) away from the page, so the film never waits for a picture: each one is sent
   as plain grey bytes, bottom row first, ready for the graphics card. Sends `null` when this phone can't do it here. */

const page = self as unknown as { postMessage: (m: unknown, give?: Transferable[]) => void; onmessage: ((e: MessageEvent<{ base: string; names: (number | 'm')[] }>) => void) | null }

async function unpack(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const picture = await createImageBitmap(await (await fetch(url)).blob()), { width: w, height: h } = picture
  const x = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!
  x.drawImage(picture, 0, 0)
  picture.close()
  // Four bytes a point, all grey: the first of them is enough.
  const all = new Uint32Array(x.getImageData(0, 0, w, h).data.buffer), grey = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let from = y * w, to = (h - 1 - y) * w, end = from + w; from < end;) grey[to++] = all[from++] & 255
  return grey
}

page.onmessage = async ({ data: { base, names } }) => {
  try {
    for (const i of names) {
      const grey = await unpack(`${base}smoke/${i}.webp`)
      page.postMessage({ i, grey }, [grey.buffer])
    }
  } catch { page.postMessage(null) }
}
