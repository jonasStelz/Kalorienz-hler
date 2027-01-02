import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkKey, estimateMeal } from '../src/data/gemini'

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const answer = (text: string) => reply(200, { candidates: [{ content: { parts: [{ text: 'Denken {', thought: true }, { text }] } }] })
const limit = () => reply(429, { error: { status: 'RESOURCE_EXHAUSTED' } })
const fetchMock = vi.fn()
beforeEach(() => { vi.stubGlobal('fetch', fetchMock); vi.stubGlobal('navigator', { onLine: true }) })
afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals() })

it('sends only the photo and reads the answer', async () => {
  fetchMock.mockResolvedValueOnce(answer('{"items":[{"name":"Reis","grams":200,"kcal":260}]}'))
  expect(await estimateMeal({ jpeg: 'QUJD' }, 'secret')).toMatchObject({ items: [{ name: 'Reis', grams: 200, per: { kcal: 130, fat: null } }] })
  const [url, options] = fetchMock.mock.calls[0]!
  expect(url).not.toContain('secret')
  expect(options.headers['x-goog-api-key']).toBe('secret')
  expect(JSON.parse(options.body).contents[0].parts[0]).toEqual({ inlineData: { mimeType: 'image/jpeg', data: 'QUJD' } })
})
it('sends corrections along', async () => {
  fetchMock.mockResolvedValueOnce(answer('{"items":[{"name":"a","grams":1}]}'))
  await estimateMeal({ jpeg: '' }, 'k', [{ guess: { name: 'Spaghetti', grams: 280, kcal: 150 }, actual: { name: 'Spaghetti', grams: 350, kcal: 150 } }])
  expect(JSON.parse(fetchMock.mock.calls[0]![1].body).contents[0].parts[1].text).toContain('- Spaghetti, 280 → 350 g\n')
})
it('sends a note along with the photo, and says nothing about one without it', async () => {
  fetchMock.mockImplementation(async () => answer('{"items":[{"name":"a","grams":1}]}'))
  await estimateMeal({ jpeg: 'QUJD', note: 'mit "Butter",\nhalbe Portion' }, 'k')
  await estimateMeal({ jpeg: 'QUJD', note: '' }, 'k')
  const [withNote, without] = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).contents[0].parts)
  expect(withNote).toHaveLength(3)
  expect(withNote[0].inlineData.data).toBe('QUJD')
  expect(withNote[1].text).toContain('dazugeschrieben')
  expect(withNote[2]).toEqual({ text: 'Text der Person: "mit \\"Butter\\",\\nhalbe Portion"' })
  expect(without).toHaveLength(2)
  expect(without[1].text).not.toContain('dazugeschrieben')
})
it('sends a description as data, without a photo', async () => {
  fetchMock.mockResolvedValueOnce(answer('{"dish":"Halbe Semmel mit Butter","items":[{"name":"Semmel","grams":30,"kcal":84},{"name":"Butter","grams":10,"kcal":75}]}'))
  expect(await estimateMeal({ text: 'halbe Semmel\nmit "Butter"' }, 'k', [{ guess: { name: 'Butter', grams: 5, kcal: 750 }, actual: { name: 'Butter', grams: 10, kcal: 750 } }])).toMatchObject({ dish: 'Halbe Semmel mit Butter', items: [{ name: 'Semmel', grams: 30 }, { name: 'Butter' }] })
  const { parts } = JSON.parse(fetchMock.mock.calls[0]![1].body).contents[0]
  expect(parts).toHaveLength(2)
  expect(parts[0].text).toContain('- Butter, 5 → 10 g\n')
  expect(parts[0].text).not.toContain('Foto')
  expect(parts[1]).toEqual({ text: 'Text der Person: "halbe Semmel\\nmit \\"Butter\\""' })
})
it('tries the next model when one is used up or retired', async () => {
  fetchMock.mockResolvedValueOnce(limit()).mockResolvedValueOnce(reply(404, {})).mockResolvedValueOnce(answer('{"items":[{"name":"a","grams":1}]}'))
  expect(await estimateMeal({ jpeg: '' }, 'k')).toHaveProperty('items')
  fetchMock.mockResolvedValueOnce(limit()).mockResolvedValueOnce(reply(503, {})).mockResolvedValueOnce(reply(503, {}))
  expect(await estimateMeal({ jpeg: '' }, 'k')).toMatchObject({ failure: 'limit' })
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
    // Read anew for each model that is asked.
    fetchMock.mockImplementation(async () => { if (result instanceof Response) return result.clone(); throw result })
    expect(await estimateMeal({ jpeg: '' }, 'k')).toMatchObject({ failure })
  }
  vi.stubGlobal('navigator', { onLine: false })
  expect(await estimateMeal({ jpeg: '' }, 'k')).toMatchObject({ failure: 'offline' })
})
it('checks a key', async () => {
  fetchMock.mockResolvedValueOnce(reply(200, {}))
  expect(await checkKey('k')).toBeNull()
})

describe('slow models', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })
  const hang = (_url: string, { signal }: RequestInit) => new Promise((_resolve, reject) => { signal!.addEventListener('abort', () => reject(signal!.reason)) })

  it('asks the next model when one does not answer', async () => {
    fetchMock.mockImplementationOnce(hang).mockResolvedValueOnce(answer('{"items":[{"name":"a","grams":1}]}'))
    const result = estimateMeal({ jpeg: '' }, 'k')
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await result).toMatchObject({ model: 'gemini-3.6-flash' })
    expect(fetchMock.mock.calls[0]![1].signal.aborted).toBe(true)
  })
  it('gives up when no model answers', async () => {
    fetchMock.mockImplementation(hang)
    const result = estimateMeal({ jpeg: '' }, 'k')
    await vi.advanceTimersByTimeAsync(90_000)
    expect(await result).toMatchObject({ failure: 'timeout' })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
  it('can be cancelled', async () => {
    fetchMock.mockImplementation(hang)
    const cancel = new AbortController()
    const result = estimateMeal({ jpeg: '' }, 'k', [], cancel.signal)
    cancel.abort()
    expect(await result).toMatchObject({ failure: 'cancelled' })
  })
})
