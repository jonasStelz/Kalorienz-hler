import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { checkKey, estimateMeal } from '../src/data/gemini'

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const answer = (text: string) => reply(200, { candidates: [{ content: { parts: [{ text: 'Denken {', thought: true }, { text }] } }] })
const limit = () => reply(429, { error: { status: 'RESOURCE_EXHAUSTED' } })
const fetchMock = vi.fn()
beforeEach(() => { vi.stubGlobal('fetch', fetchMock); vi.stubGlobal('navigator', { onLine: true }) })
afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals() })

it('sends only the photo and reads the answer', async () => {
  fetchMock.mockResolvedValueOnce(answer('{"items":[{"name":"Reis","grams":200,"kcal":260}]}'))
  expect(await estimateMeal('QUJD', 'secret')).toMatchObject({ items: [{ name: 'Reis', grams: 200, per: { kcal: 130, fat: null } }] })
  const [url, options] = fetchMock.mock.calls[0]!
  expect(url).not.toContain('secret')
  expect(options.headers['x-goog-api-key']).toBe('secret')
  expect(JSON.parse(options.body).contents[0].parts[0]).toEqual({ inlineData: { mimeType: 'image/jpeg', data: 'QUJD' } })
})
it('tries the next model when one is used up or retired', async () => {
  fetchMock.mockResolvedValueOnce(limit()).mockResolvedValueOnce(reply(404, {})).mockResolvedValueOnce(answer('{"items":[{"name":"a","grams":1}]}'))
  expect(await estimateMeal('', 'k')).toHaveProperty('items')
  fetchMock.mockResolvedValueOnce(limit()).mockResolvedValueOnce(reply(503, {})).mockResolvedValueOnce(reply(503, {}))
  expect(await estimateMeal('', 'k')).toMatchObject({ failure: 'limit' })
})
it('names the reason of a failure', async () => {
  const cases: [Response | Error, string][] = [
    [reply(400, { error: { status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } }), 'key'],
    [reply(403, { error: { status: 'PERMISSION_DENIED' } }), 'key'],
    [reply(400, { error: { status: 'FAILED_PRECONDITION' } }), 'region'],
    [reply(400, { error: { status: 'INVALID_ARGUMENT' } }), 'answer'],
    [answer('{"items":[]}'), 'nothing'], [answer('Nein.'), 'answer'],
    [new TypeError('Failed to fetch'), 'unreachable'], [new DOMException('', 'TimeoutError'), 'timeout'],
  ]
  for (const [result, failure] of cases) {
    if (result instanceof Response) fetchMock.mockResolvedValueOnce(result)
    else fetchMock.mockRejectedValueOnce(result)
    expect(await estimateMeal('', 'k')).toMatchObject({ failure })
  }
  vi.stubGlobal('navigator', { onLine: false })
  expect(await estimateMeal('', 'k')).toMatchObject({ failure: 'offline' })
})
it('checks a key', async () => {
  fetchMock.mockResolvedValueOnce(reply(200, {}))
  expect(await checkKey('k')).toBeNull()
})
