import { afterEach, describe, expect, it, vi } from 'vitest'
import worker from './index.js'

// The Vercel copy has no timer (no env.REST): it must pass rest requests on to the Cloudflare copy.
const env = { ALLOWED_ORIGINS: 'https://mahmoudkh123.github.io', PASSCODE: 'pass' }
const sub = { endpoint: 'https://web.push.apple.com/QH', keys: { p256dh: 'p', auth: 'a' } }
const call = (body, extra = {}) => worker.fetch(new Request('https://repfuel-ai.vercel.app/api/ai', {
  method: 'POST',
  headers: { Origin: 'https://mahmoudkh123.github.io', 'X-RepFuel-Pass': 'pass', 'Content-Type': 'application/json', ...extra },
  body: JSON.stringify(body),
}), env)

afterEach(() => vi.unstubAllGlobals())

describe('rest mode without the timer (Vercel)', () => {
  it('passes the request on to Cloudflare with the passcode and origin', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const at = Date.now() + 90_000
    const res = await call({ mode: 'rest', sub, at, title: 'Rest over', body: 'Go: Bench' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://repfuel-ai.repfuel-app.workers.dev')
    expect(init.headers['X-RepFuel-Pass']).toBe('pass')
    expect(init.headers.Origin).toBe('https://mahmoudkh123.github.io')
    expect(init.headers['X-RepFuel-Fwd']).toBe('1')
    expect(JSON.parse(init.body)).toMatchObject({ mode: 'rest', at, sub })
  })

  it('never forwards a forwarded request (no loop)', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const res = await call({ mode: 'rest', sub, at: null }, { 'X-RepFuel-Fwd': '1' })
    expect(res.status).toBe(501)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('checks the request before passing it on', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    expect((await call({ mode: 'rest', sub: { ...sub, endpoint: 'https://evil.example.com/x' }, at: null })).status).toBe(400)
    expect((await call({ mode: 'rest', sub, at: Date.now() + 3 * 3600_000 })).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('says so when Cloudflare cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed') }))
    expect((await call({ mode: 'rest', sub, at: null })).status).toBe(502)
  })
})
