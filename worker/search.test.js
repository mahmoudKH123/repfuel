import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker from './index.js'
import { PICS } from '../src/logic/foodArt'

// Claude and the web search are faked: these tests check what is sent to them and what the app gets back.
const env = { ALLOWED_ORIGINS: 'https://mahmoudkh123.github.io', PASSCODE: 'pass', PROVIDER: 'claude', ANTHROPIC_API_KEY: 'k', TAVILY_API_KEY: 't' }
const item = { name: 'Fried eggs', matchId: 0, amount: 0, eatenGrams: 100, servingLabel: '1 egg', gramsPerServing: 50, liquid: false, statedWeight: false, kcal: 184, protein: 12.6, carbs: 0.8, fat: 14, confidence: 'high', note: '', source: 'fdc.nal.usda.gov', sourceUrl: 'https://fdc.nal.usda.gov/egg', sourceType: 'database' }
const foods = '#7 | Fried eggs | per 1 serving | 92 kcal, P 6 C 0 F 7\n#9 | Baladi bread | per 100 g | 267 kcal, P 9 C 53 F 2'
const pics = 'eggs=Fried eggs, liver=Chicken liver'

let sent, queries, answer
const sse = (text) => new Response([
  { type: 'message_start', message: { usage: {} } },
  { type: 'content_block_delta', delta: { type: 'text_delta', text: text.slice(0, 40) } },
  { type: 'content_block_delta', delta: { type: 'text_delta', text: text.slice(40) } },
  { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: {} },
].map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), { status: 200 })

beforeEach(() => {
  sent = []
  queries = ['fried egg calories']
  answer = { mealName: 'Eggs', items: [item] }
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    const body = JSON.parse(init.body)
    if (url.includes('tavily')) {
      sent.push({ to: 'web', body })
      return new Response(JSON.stringify({ results: [{ url: 'https://fdc.nal.usda.gov/egg', title: 'Egg', content: 'Egg 184 kcal per 100 g' }] }))
    }
    const plan = !!body.output_config.format.schema.properties.queries
    sent.push({ to: plan ? 'plan' : 'answer', body })
    if (plan) return new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ queries }) }] }))
    return body.stream ? sse(JSON.stringify(answer)) : new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(answer) }] }))
  }))
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

const ask = async (body) => {
  const res = await worker.fetch(new Request('https://x.dev', {
    method: 'POST', headers: { Origin: 'https://mahmoudkh123.github.io', 'X-RepFuel-Pass': 'pass' }, body: JSON.stringify(body),
  }), env)
  if (!body.stream && body.mode !== 'photo') return { res, done: await res.json() }
  const events = (await res.text()).split('\n\n').filter(Boolean).map((l) => JSON.parse(l.slice(5)))
  return { res, events, done: events.at(-1) }
}
const to = (who) => sent.filter((s) => s.to === who).map((s) => s.body)
const parts = (body, n = 0) => body.messages[n].content
const words = (body, n = 0) => parts(body, n).filter((p) => p.type === 'text').map((p) => p.text).join('')
const images = (body) => body.messages.flatMap((m) => m.content).filter((p) => p.type === 'image').length
const fields = (body) => Object.keys(body.output_config.format.schema.properties.items.items.properties)

describe('words and photo together (v: 2)', () => {
  it('shows the photo to the planner and to the AI that works out the numbers', async () => {
    answer.items = [{ ...item, photoCount: 3, x: 24.4, y: 40, pic: 'eggs' }]
    const { done } = await ask({ mode: 'search', stream: true, v: 2, text: '2 fried eggs', foods, pics, image: 'AAAA', mimeType: 'image/jpeg' })
    expect(images(to('plan')[0])).toBe(1)
    expect(images(to('answer')[0])).toBe(1)
    expect(words(to('answer')[0])).toContain('Read the words and the photo TOGETHER')
    expect(words(to('answer')[0])).toContain('Meal: 2 fried eggs (photo attached)')
    expect(fields(to('answer')[0])).toEqual(expect.arrayContaining(['photoCount', 'x', 'y', 'pic']))
    expect(done).toMatchObject({ t: 'done', photo: true, meal: { items: [{ photoCount: 3, x: 24, y: 40, pic: 'eggs' }] } })
    expect(done.ctx.photo).toBe(true)
  })

  it('without a photo there is nothing about one, and it says the photo was not used', async () => {
    const { done } = await ask({ mode: 'search', stream: true, v: 2, text: '2 fried eggs', foods: '', pics })
    expect(images(to('answer')[0])).toBe(0)
    expect(words(to('answer')[0])).not.toContain('PHOTO of this meal is attached')
    expect(fields(to('answer')[0])).toContain('pic')
    expect(fields(to('answer')[0])).not.toContain('photoCount')
    expect(done.photo).toBe(false)
    expect(done.meal.items[0]).not.toHaveProperty('x')
  })

  it('a photo that is too big is not used, and the app is told', async () => {
    const { done } = await ask({ mode: 'search', stream: true, v: 2, text: 'eggs', foods: '', pics, image: 'A'.repeat(4_000_001) })
    expect(images(to('answer')[0])).toBe(0)
    expect(done.photo).toBe(false)
  })

  it('uses a saved food it was given, and drops made-up foods, pictures and places', async () => {
    answer.items = [{ ...item, matchId: 7, amount: 2, pic: 'pizza', x: 140, y: -3, photoCount: 0 }, { ...item, name: 'Bread', matchId: 55, pic: 'liver', x: 50, y: 50, photoCount: 1 }]
    const { done } = await ask({ mode: 'search', stream: true, v: 2, text: '2 fried eggs and bread', foods, pics, image: 'AAAA' })
    expect(words(to('answer')[0])).toContain('#7 | Fried eggs')
    expect(words(to('answer')[0])).not.toContain('matchId = 0 and amount = 0 always')
    expect(words(to('plan')[0])).toContain('Do not search for an item that clearly is one of them')
    expect(done.meal.items[0]).toMatchObject({ matchId: 7, amount: 2, pic: '', x: 0, y: 0 })
    expect(done.meal.items[1]).toMatchObject({ matchId: 0, pic: 'liver', x: 50, y: 50 })
  })

  it('a fix continues the talk without sending the meal photo again', async () => {
    const first = await ask({ mode: 'search', stream: true, v: 2, text: '2 fried eggs', foods, pics, image: 'AAAA' })
    sent = []
    queries = []
    const { done } = await ask({ mode: 'search', stream: true, v: 2, text: '2 fried eggs', foods, pics, fix: 'it was 3 eggs', current: 'Fried eggs: 2 eggs = 184 kcal', ctx: first.done.ctx })
    const body = to('answer')[0]
    expect(body.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user'])
    expect(images(body)).toBe(0)
    expect(words(body)).toContain('a photo of it was attached; your answer below already used it')
    expect(words(body, 2)).toContain('Correction: it was 3 eggs')
    expect(fields(body)).not.toContain('photoCount')
    expect(to('web')).toHaveLength(0)
    expect(done.ctx).toMatchObject({ photo: true, fixes: ['it was 3 eggs'] })
  })

  it('a photo sent with a fix is still read', async () => {
    const first = await ask({ mode: 'search', stream: true, v: 2, text: 'yogurt', foods: '', pics })
    sent = []
    const { done } = await ask({ mode: 'search', stream: true, v: 2, text: 'yogurt', foods: '', pics, fix: '(photo)', current: 'Yogurt', ctx: first.done.ctx, image: 'BBBB' })
    expect(to('plan')).toHaveLength(0)
    expect(images(to('answer')[0])).toBe(1)
    expect(done.photo).toBe(true)
  })

  it('a photo on its own also gets places and pictures', async () => {
    answer = { kind: 'food', seen: 'Eggs', label: null, mealName: 'Eggs', items: [{ ...item, x: 30, y: 60, pic: 'eggs' }], note: '' }
    const { done } = await ask({ mode: 'photo', v: 2, image: 'AAAA', foods, pics })
    expect(fields(to('answer')[0])).toEqual(expect.arrayContaining(['x', 'y', 'pic']))
    expect(done).toMatchObject({ kind: 'food', meal: { items: [{ x: 30, y: 60, pic: 'eggs' }] } })
  })
})

describe('the app version before (no v)', () => {
  it('gets the same request and answer shape as always', async () => {
    const { done } = await ask({ mode: 'search', stream: true, text: '2 fried eggs', foods, image: 'AAAA', pics })
    const body = to('answer')[0]
    expect(images(body)).toBe(0)
    expect(fields(body)).toEqual([...Object.keys(item).filter((k) => !k.startsWith('source')), 'source', 'sourceUrl', 'sourceType'].sort((a, b) => fields(body).indexOf(a) - fields(body).indexOf(b)))
    expect(words(body)).toContain('matchId = 0 and amount = 0 always')
    expect(words(body)).not.toContain('#7 | Fried eggs')
    expect(Object.keys(done).sort()).toEqual(['ctx', 'meal', 'model', 't'])
    expect(Object.keys(done.ctx).sort()).toEqual(['answer', 'fixes', 'sites', 'urls', 'web'])
    expect(done.meal.items[0]).toEqual(item)
  })

  it('also without live steps, and for a photo alone', async () => {
    expect((await ask({ mode: 'search', text: '2 fried eggs' })).done.meal.items[0]).toEqual(item)
    answer = { kind: 'food', seen: 'Eggs', label: null, mealName: 'Eggs', items: [item], note: '' }
    const { done } = await ask({ mode: 'photo', image: 'AAAA', foods })
    expect(fields(to('answer').at(-1))).not.toContain('x')
    expect(done.meal.items[0]).toEqual(item)
  })
})

describe('ready pictures', () => {
  it('offers every picture the app has, and takes the last one as an answer', async () => {
    const all = Object.entries(PICS).map(([key, p]) => `${key}=${p.name}`)
    const last = Object.keys(PICS).at(-1)
    answer.items = [{ ...item, pic: last }]
    const { done } = await ask({ mode: 'search', stream: true, v: 2, text: 'mustard', foods: '', pics: all.join(', ') })
    expect(words(to('answer')[0])).toContain(`Pictures: ${all.join(', ')}`)
    expect(done.meal.items[0].pic).toBe(last)
  })
})

describe('safe-side rule', () => {
  it('is only for restaurant food without real numbers; the rest is the closest estimate', async () => {
    await ask({ mode: 'search', stream: true, v: 2, text: 'shawarma', foods: '', pics })
    const rules = words(to('answer')[0])
    expect(rules).toContain('add about 15% ONCE')
    expect(rules).toContain('your CLOSEST honest estimate, not padded up or down')
    expect(rules).not.toMatch(/high-end estimate|HIGH end/i)
  })
})
