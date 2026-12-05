import type { ReportPhoto } from '../db/types'
import type { ReportScores } from '../logic/report'
import { formatDay } from '../logic/dates'
import { load } from './photo'
import { TOILET_PATHS } from './toiletPaths'

export type ExportKind = 'image' | 'pdf'

export interface ReportData {
  name: string
  first: string
  last: string
  photos: Partial<Record<ReportPhoto, string>>
  oldDiet: string
  /** Put the old diet in the export (off = left out, the rest renumbers). */
  includeDiet: boolean
  scores: ReportScores
  weights: { day: number; date: string; kg?: number; toilet: boolean }[]
  questions: string[]
}

const W = 1080
const PAD = 72
const INNER = W - PAD * 2
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif'
const ROUND = 'ui-rounded, "SF Pro Rounded", -apple-system, sans-serif'

/** The report drawn as one tall picture (no libraries), in the app's current light/dark colours. */
export async function renderReport(d: ReportData): Promise<HTMLCanvasElement> {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback
  const dark = document.documentElement.dataset.theme === 'dark'
  const col = {
    bg: dark ? '#0b0c0f' : '#f4f5f8', card: dark ? '#17181c' : '#ffffff', text: v('--text', '#111114'), text2: v('--text2', '#6c6c72'),
    line: dark ? 'rgba(255,255,255,0.10)' : 'rgba(60,60,67,0.12)', track: dark ? 'rgba(120,120,128,0.28)' : 'rgba(120,120,128,0.16)',
    accent: v('--accent', '#4f5bd5'), green: v('--kcal', '#1fa34a'), grey: dark ? '#48484a' : '#8e8e93',
  }
  const rings: { label: string; value: number | null; c: string }[] = [
    { label: 'Diet', value: d.scores.diet, c: v('--kcal', '#1fa34a') },
    { label: 'Sleep', value: d.scores.sleep, c: v('--ai', '#7a62c9') },
    { label: 'Water', value: d.scores.water, c: v('--water', '#0a9ee0') },
    { label: 'Workout', value: d.scores.workout, c: v('--fb-done', '#c27a0e') },
    { label: 'Cardio', value: d.scores.cardio, c: v('--fat', '#b65670') },
  ]
  const photos = await Promise.all((['front', 'side', 'back'] as const).map(async (k) => (d.photos[k] ? load(d.photos[k]!) : null)))

  // Two passes: measure the height, then draw for real.
  const draw = (ctx: CanvasRenderingContext2D, paint: boolean): number => {
    const font = (size: number, weight = 400, family = FONT) => { ctx.font = `${weight} ${size}px ${family}` }
    const text = (s: string, x: number, y: number, color: string, align: CanvasTextAlign = 'left') => {
      if (!paint) return
      ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, y)
    }
    const rrect = (x: number, y: number, w: number, h: number, r: number, color: string) => {
      if (!paint) return
      ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill()
    }
    const wrap = (s: string, maxW: number): string[] => {
      const out: string[] = []
      for (const para of s.split('\n')) {
        if (!para.trim()) { out.push(''); continue }
        let line = ''
        for (let word of para.split(/\s+/)) {
          // A word wider than the line (a long link) is broken across lines instead of running off the edge.
          while (ctx.measureText(word).width > maxW) {
            let n = word.length - 1
            while (n > 1 && ctx.measureText(word.slice(0, n)).width > maxW) n--
            if (line) { out.push(line); line = '' }
            out.push(word.slice(0, n)); word = word.slice(n)
          }
          const tryLine = line ? `${line} ${word}` : word
          if (ctx.measureText(tryLine).width <= maxW || !line) line = tryLine
          else { out.push(line); line = word }
        }
        out.push(line)
      }
      return out
    }
    const heading = (n: number, title: string, y: number) => {
      if (paint) { ctx.fillStyle = col.accent; ctx.beginPath(); ctx.arc(PAD + 20, y - 14, 20, 0, Math.PI * 2); ctx.fill() }
      font(22, 800, ROUND); text(String(n), PAD + 20, y - 6, '#ffffff', 'center')
      font(36, 700); text(title, PAD + 56, y, col.text)
      return y + 36
    }

    if (paint) { ctx.fillStyle = col.bg; ctx.fillRect(0, 0, W, ctx.canvas.height / (ctx.getTransform().d || 1)) }
    let y = PAD + 26
    font(24, 700); ctx.letterSpacing = '2px'
    text(`${d.name.toUpperCase()} · WEEKLY REPORT`, PAD, y, col.text2)
    ctx.letterSpacing = '0px'
    y += 82
    font(76, 900, ROUND)
    text(`${formatDay(d.first, { day: 'numeric', month: 'short' })} – ${formatDay(d.last, { day: 'numeric', month: 'short', year: 'numeric' })}`.toUpperCase(), PAD - 3, y, col.text)
    y += 30
    if (paint) { ctx.fillStyle = col.accent; ctx.fillRect(PAD, y, 96, 8) }
    y += 72

    let sec = 0
    // 1 Photos
    y = heading(++sec, 'Progress photos', y)
    const gap = 24, pw = (INNER - gap * 2) / 3, ph = pw * 4 / 3
    ;(['Front', 'Side', 'Back']).forEach((label, i) => {
      const x = PAD + i * (pw + gap)
      const img = photos[i]
      rrect(x, y, pw, ph, 28, col.card)
      if (paint && img) {
        ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, pw, ph, 28); ctx.clip()
        const k = Math.max(pw / img.naturalWidth, ph / img.naturalHeight)
        const iw = img.naturalWidth * k, ih = img.naturalHeight * k
        ctx.drawImage(img, x + (pw - iw) / 2, y + (ph - ih) / 2, iw, ih)
        ctx.restore()
      } else { font(26, 500); text('No photo', x + pw / 2, y + ph / 2 + 9, col.text2, 'center') }
      font(26, 600); text(label, x + pw / 2, y + ph + 42, col.text, 'center')
    })
    y += ph + 42 + 80

    // 2 Old diet (optional): small text, two columns once it's long, empty lines squeezed, so a long diet
    // stays a compact block instead of stretching the picture.
    if (d.includeDiet) {
      y = heading(++sec, 'Old diet', y)
      const has = !!d.oldDiet.trim()
      const raw = has ? d.oldDiet.trim().replace(/\n[ \t]*(\n[ \t]*)+/g, '\n\n') : 'Not filled in'
      const LH = 30, gap = 36
      font(21, 400)
      let cols = [wrap(raw, INNER - 64)]
      if (cols[0].length > 14) {
        const lines = wrap(raw, (INNER - 64 - gap) / 2)
        let cut = Math.ceil(lines.length / 2)
        while (cut < lines.length && !lines[cut].trim()) cut++
        cols = [lines.slice(0, cut), lines.slice(cut)]
      }
      const dh = Math.max(...cols.map((c) => c.length)) * LH + 44
      rrect(PAD, y, INNER, dh, 28, col.card)
      if (paint && cols.length === 2) { ctx.fillStyle = col.line; ctx.fillRect(PAD + INNER / 2 - 1, y + 28, 2, dh - 56) }
      cols.forEach((c, ci) => c.forEach((l, i) => text(l, PAD + 32 + ci * ((INNER - 64 + gap) / 2), y + 44 + i * LH, has ? col.text : col.text2)))
      y += dh + 80
    }

    // 3 Scores
    y = heading(++sec, 'This week', y)
    const R = 66, slot = INNER / 5
    rings.forEach((r, i) => {
      const cx = PAD + slot * i + slot / 2, cy = y + R + 12
      if (paint) {
        ctx.lineWidth = 16; ctx.lineCap = 'round'
        ctx.strokeStyle = col.track; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke()
        if (r.value) { ctx.strokeStyle = r.c; ctx.beginPath(); ctx.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * r.value) / 100); ctx.stroke() }
      }
      font(r.value === 100 ? 36 : 40, 800, ROUND); text(r.value === null ? '–' : `${r.value}%`, cx, cy + 14, col.text, 'center')
      font(26, 600); text(r.label, cx, cy + R + 52, col.text, 'center')
    })
    y += R * 2 + 12 + 52 + 80

    // 4 Weight
    y = heading(++sec, 'Scale weight', y)
    const rowH = 84
    rrect(PAD, y, INNER, rowH * d.weights.length + 16, 28, col.card)
    d.weights.forEach((w, i) => {
      const ry = y + 8 + i * rowH
      if (paint && i) { ctx.fillStyle = col.line; ctx.fillRect(PAD + 32, ry, INNER - 64, 2) }
      font(28, 700); text(`Day ${w.day}`, PAD + 32, ry + 52, col.text)
      font(26, 500); text(formatDay(w.date, { weekday: 'short', day: 'numeric', month: 'short' }), PAD + 170, ry + 52, col.text2)
      font(32, 700, ROUND); text(w.kg === undefined ? '–' : `${w.kg} kg`, PAD + INNER - 290, ry + 54, col.text, 'right')
      // A day with nothing filled in (no weight, no toilet tick) stays blank rather than saying "Before toilet".
      if (w.kg !== undefined || w.toilet) {
        if (paint) {
          ctx.save(); ctx.translate(PAD + INNER - 260, ry + 20); ctx.scale(44 / 24, 44 / 24)
          ctx.fillStyle = w.toilet ? col.green : col.grey
          for (const p of Object.values(TOILET_PATHS)) ctx.fill(new Path2D(p))
          ctx.restore()
        }
        font(24, 600); text(w.toilet ? 'After toilet' : 'Before toilet', PAD + INNER - 200, ry + 51, w.toilet ? col.green : col.text2)
      }
    })
    y += rowH * d.weights.length + 16 + 80

    // 5 Questions
    y = heading(++sec, 'Questions', y)
    font(28, 400)
    const qs = d.questions.length ? d.questions : ['No questions this week']
    qs.forEach((q, i) => {
      const lines = wrap(q, INNER - 64)
      if (d.questions.length) { font(28, 800, ROUND); text(`${i + 1}.`, PAD, y + 34, col.accent); font(28, 400) }
      lines.forEach((l, j) => text(l, PAD + (d.questions.length ? 56 : 0), y + 34 + j * 42, d.questions.length ? col.text : col.text2))
      y += lines.length * 42 + 22
    })
    y += 60
    font(22, 600); text('Made with RepFuel', W / 2, y, col.text2, 'center')
    return y + PAD - 20
  }

  const probe = document.createElement('canvas').getContext('2d')!
  const H = Math.ceil(draw(probe, false))
  // iPhone Safari won't make a canvas over ~16.7 million pixels; a very long report is drawn smaller to fit.
  const k = Math.min(1, Math.sqrt(16_000_000 / (W * H)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.floor(W * k); canvas.height = Math.floor(H * k)
  const ctx = canvas.getContext('2d')!
  ctx.scale(k, k)
  draw(ctx, true)
  return canvas
}

/** Wraps a JPEG in a one-page PDF the width of an A4 sheet (as tall as the report needs). No libraries. */
export function jpegToPdf(jpeg: Uint8Array, w: number, h: number): Blob {
  const pw = 595.28, ph = Math.round((h / w) * pw * 100) / 100
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const offsets: number[] = []
  let size = 0
  const push = (p: string | Uint8Array) => { const b = typeof p === 'string' ? enc.encode(p) : p; parts.push(b); size += b.length }
  const obj = (n: number, body: string) => { offsets[n] = size; push(`${n} 0 obj\n${body}\nendobj\n`) }
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`)
  offsets[4] = size
  push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`)
  push(jpeg)
  push('\nendstream\nendobj\n')
  const draw = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`
  obj(5, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`)
  const xref = size
  push(`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`)
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts as BlobPart[], { type: 'application/pdf' })
}

const toBlob = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), type, q))

/** Makes the file, then returns a function that hands it to the share sheet (or downloads it where sharing files isn't offered). */
export async function exportReport(kind: ExportKind, d: ReportData): Promise<() => Promise<void>> {
  const canvas = await renderReport(d)
  const base = `RepFuel report ${formatDay(d.first, { day: 'numeric', month: 'short' })} - ${formatDay(d.last, { day: 'numeric', month: 'short', year: 'numeric' })}`
  let blob: Blob, name: string
  if (kind === 'image') { blob = await toBlob(canvas, 'image/png'); name = `${base}.png` }
  else {
    const jpeg = new Uint8Array(await (await toBlob(canvas, 'image/jpeg', 0.9)).arrayBuffer())
    blob = jpegToPdf(jpeg, canvas.width, canvas.height); name = `${base}.pdf`
  }
  const file = new File([blob], name, { type: blob.type })
  return async () => {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: base }); return }
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = name
    document.body.append(a); a.click(); a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
}
