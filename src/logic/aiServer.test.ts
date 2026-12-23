import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/* Which AI server a request goes to. In Egypt the first one (Cloudflare) is often blocked, so the second must not be given up on easily. */

const [CLOUDFLARE, VERCEL] = ['https://repfuel-ai.repfuel-app.workers.dev', 'https://repfuel-ai.vercel.app/api/ai']
const meal = { name: 'Eggs', items: [{ name: 'Eggs' }] }

/** `reach(url, method, nth)` = does the nth call of that kind to that server get through? */
async function ask(reach: (url: string, method: string, nth: number) => boolean) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string, o: RequestInit) => {
    const key = `${o.method} ${url === VERCEL ? 'vercel' : 'cloudflare'}`
    calls.push(key)
    if (!reach(url, o.method!, calls.filter((c) => c === key).length)) throw new TypeError('Failed to fetch')
    return o.method === 'GET' ? new Response(null, { status: 200 }) : Response.json({ meal })
  })
  const { askMeal } = await import('./ai')
  return { calls, answer: await askMeal('eggs', '').catch((e: Error) => e.message) }
}

describe('reaching an AI server', () => {
  beforeEach(() => {
    vi.resetModules()
    const kept = new Map([['rf-ai-pass', 'test'], ['rf-ai-server', VERCEL]])
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('tries the usual server again after one failed check, when the other one is blocked', async () => {
    const { answer, calls } = await ask((url, method, nth) => url === VERCEL && !(method === 'GET' && nth === 1))
    expect(answer).toEqual(meal)
    expect(calls.filter((c) => c.startsWith('POST'))).toEqual(['POST vercel'])
  })

  it('sends again when the connection drops and no other server answers', async () => {
    const { answer } = await ask((url, method, nth) => url === VERCEL && !(method === 'POST' && nth === 1))
    expect(answer).toEqual(meal)
  })

  it('moves to the other server when the usual one is really blocked', async () => {
    const { answer, calls } = await ask((url) => url === CLOUDFLARE)
    expect(answer).toEqual(meal)
    expect(calls.filter((c) => c.startsWith('POST'))).toEqual(['POST cloudflare'])
  })

  it('says so when nothing can be reached, and sends nothing', async () => {
    const { answer, calls } = await ask(() => false)
    expect(answer).toMatch(/Could not reach the AI/)
    expect(calls.some((c) => c.startsWith('POST'))).toBe(false)
  })
})
