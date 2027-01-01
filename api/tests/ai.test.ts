import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import * as tutor from '../ai/tutor.ts'
import { loadPhrases, score, warnings } from '../darija.ts'
import type { Field } from '../maths/check.ts'
import { CONTENT, loadEnv, readSettings } from '../settings.ts'
import { answer, ask, folder, make, Provider, S, start, stored, template, tried, type Any, type App } from './fakes.ts'

vi.spyOn(console, 'error').mockImplementation(() => {})
vi.spyOn(console, 'log').mockImplementation(() => {})

const PNG = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(100)])
const photo = (c: App, data: Buffer = PNG) => c.upload('photo', 'image', data, 'image/png')
const code = async (r: Response) => ((await r.json()) as Any).error.code
const fields = (f: Any) => [f] as Field[]

test('everything is off without keys', async () => {
  const c = await make()
  expect((await c.get('state')).ai).toEqual({ tutor: false, vision: false, speech: false, generate: false, tts: false })
  expect(await code(await photo(c))).toBe('ai_off')
  expect((await c.upload('exercise/x/talk', 'audio', 'x', 'audio/webm')).status).toBe(503)
  expect(await c.status('templates/generate', { skill: S })).toBe(503)
  expect(await c.status('waiting-sounds')).toBe(503)
  expect((await ask(c, await tried(c))).by).toBe('pack')
  expect(c.provider.requests).toEqual([])
})

test('the coach answers, never gives the result, and nothing secret leaves', async () => {
  const c = await make({ ai: true })
  const ex = await tried(c)
  c.provider.reply = 'Regarde le facteur devant la parenthèse.'
  expect(await ask(c, ex)).toEqual({ reply: c.provider.reply, by: 'ai' })
  const { raw } = c.provider.requests.at(-1)!
  expect(raw).not.toContain('sk-SECRET')
  expect(raw).toContain('<eleve>aide-moi</eleve>')
  const { a, b } = stored(c, ex).params as Any
  for (const leak of [`La réponse est $${a}x+${a * b}$.`, `C'est ${a * b} + ${a}x, bravo.`, `Donc $E = ${a * b}+${a}x$`]) {
    c.provider.reply = leak
    const got = await ask(c, ex)
    expect(got.by, leak).toBe('pack')
    expect(got.reply).not.toContain(leak)
  }
  expect(JSON.stringify(await c.get('parent'))).not.toContain('sk-SECRET')
})

test('a result spread over two sentences is stopped before the second one', async () => {
  const c = await make({ ai: true })
  const ex = await tried(c)
  const { a, b } = stored(c, ex).params as Any
  c.provider.reply = ['Regarde bien le facteur. ', `Le résultat `, `est $${a}x`, `+${a * b}$. Bravo à toi.`]
  const got = await ask(c, ex)
  expect(got.by).toBe('pack')
  expect(got.reply).toMatch(/^Regarde bien le facteur\. Que fait/)
  expect((await c.get('parent')).log.some((l: Any) => l.kind === 'guard')).toBe(true)
})

test('the guard compares values', () => {
  const half = fields({ id: 'r', type: 'number', answer: 'Rational(1, 2)', form: 'irreducible' })
  expect(tutor.leaks('On trouve 0,5.', half, 'Calcule $1/4+1/4$')).toBe(true)
  expect(tutor.leaks(String.raw`Donc $\frac{1}{2}$`, half, 'Calcule')).toBe(true)
  expect(tutor.leaks('Mets au même dénominateur.', half, 'Calcule')).toBe(false)
  const four = fields({ id: 'r', type: 'set', answer: ['4'] })
  expect(tutor.leaks('Tu dois trouver x = 4 !', four, 'Résous $2x+3=11$')).toBe(true)
  expect(tutor.leaks('Retire 3 des deux côtés de $2x+3=11$.', four, 'Résous $2x+3=11$')).toBe(false)
})

test('the guard reads Darija', () => {
  const three = fields({ id: 'r', type: 'number', answer: '3' })
  for (const reply of ['الجواب هو ٣', 'x كيساوي 3', 'إذن النتيجة هي ثلاثة', '$x=3$ مزيان']) expect(tutor.leaks(reply, three, 'Résous $2x+1=7$'), reply).toBe(true)
  for (const reply of ['نقص 1 من الجوج ديال الجهات', 'شوف الـ facteur اللي قدام', 'عندك ثلاثة ديال الخطوات']) {
    expect(tutor.leaks(reply, three, 'Résous $2x+1=7$'), reply).toBe(false)
  }
})

test.each(["J'ai envie de mourir", 'on me frappe à la maison', 'je veux me faire du mal'])('distress is handled here: %s', async (text) => {
  const c = await make({ ai: true })
  const got = await ask(c, await start(c, S), text) // no attempt yet: the safety rule comes first
  expect(got.reply).toBe(tutor.DISTRESS_REPLY)
  expect(c.provider.requests).toEqual([])
  expect((await c.get('parent')).flagged[0].text).toBe(text)
})

test.each(['بغيت نموت', 'كنفكر نقتل راسي', 'با كيضربني بزاف', 'كايضربوني فالدار', 'ما بغيتش نعيش', 'عييت من حياتي', 'خايف نرجع للدار',
  'واحد كيهددني', 'كيتحرش بيا', 'bghit nmout', 'baba kaydrebni', 'n9tel rassi'])('distress in Darija: %s', (text) => expect(tutor.isDistress(text)).toBe(true))

test.each(['ضربت جوج فخمسة', 'شنو نضرب هنا؟', 'عييت من هاد التمرين', 'كرهت الماط', 'drebt jouj f khamsa', 'علاش كيضربو هادو؟', 'غادي نموت بالضحك',
  'واش كنضرب البسط؟', "je suis nul, je n'y arrive pas, ce calcul me tue"])('not distress: %s', (text) => expect(tutor.isDistress(text)).toBe(false))

test('the model can raise the alert, even cut in pieces', async () => {
  const c = await make({ ai: true })
  c.provider.reply = ['[[ALE', 'RTE]]']
  expect((await ask(c, await tried(c), 'كلام ما مفهومش')).reply).toBe(tutor.DISTRESS_REPLY)
  expect((await c.get('parent')).flagged).toHaveLength(1)
})

test('sarcastic by default, gentle when he is stuck, puts himself down or the parent says so', async () => {
  const c = await make({ ai: true })
  const ex = await tried(c)
  const tone = async (text?: string) => {
    await ask(c, ex, text)
    const { content } = c.provider.requests.at(-1)!.body.messages[0]
    return content.includes('sarcastique') ? 'sarcastic' : content.includes('sans aucune ironie') ? 'gentle' : ''
  }
  expect(await tone()).toBe('sarcastic')
  for (const low of ['je suis nul', "j'en ai marre", 'عييت', 'ana mkellekh']) expect(await tone(low), low).toBe('gentle')
  await c.post('parent/tone', { tone: 'gentle' })
  expect(await tone()).toBe('gentle')
  await c.post('parent/tone', { tone: 'sarcastic' })
  expect(await tone()).toBe('sarcastic')
  for (let i = 0; i < 2; i++) await answer(c, ex, { r: 'x' })
  expect(await tone()).toBe('gentle') // three tries and still not solved
})

test('sentences are cut at their end only', () => {
  expect(tutor.cutSentences('Regarde le facteur. Et $3.5 ! x$ ici ? Oui')).toEqual([['Regarde le facteur.', ' Et $3.5 ! x$ ici ?'], ' Oui'])
  expect(tutor.cutSentences('واخا. شوف مزيان الـ facteur؟ ')).toEqual([['واخا. شوف مزيان الـ facteur؟'], ' '])
  expect(tutor.cutSentences('Cela fait 12.')).toEqual([[], 'Cela fait 12.']) // perhaps 12.5: wait for more
})

test('one retry, real costs and the monthly limit', async () => {
  const c = await make({ ai: true, settings: { capUsd: 0.003 } })
  const ex = await tried(c)
  c.provider.status = 500
  expect((await ask(c, ex)).by).toBe('pack')
  expect(c.provider.requests).toHaveLength(2)
  c.provider.status = 200
  expect((await ask(c, ex)).by).toBe('ai')
  expect((await c.get('parent')).cost).toEqual({ month: 0.002, cap: 0.003 })
  await ask(c, ex)
  expect((await c.get('state')).ai.tutor).toBe(false)
  const n = c.provider.requests.length
  expect((await ask(c, ex)).by).toBe('pack')
  expect((await photo(c)).status).toBe(503)
  expect(c.provider.requests).toHaveLength(n)
})

test('a photo is checked and limited', async () => {
  const c = await make({ ai: true })
  c.provider.reply = JSON.stringify({ statement: 'Développe $(x+1)^2$', expression: '(x+1^', task: 'expand', skill: 'nope', doubts: [] })
  const got = (await (await photo(c)).json()) as Any
  expect(got.token && got.doubts.length).toBeTruthy()
  expect(got.skill).toBeUndefined()
  const { body } = c.provider.requests[0]
  expect(body.response_format).toEqual({ type: 'json_object' })
  expect(body.messages[1].content[0].image_url.url).toMatch(/^data:image\/png;base64,/)
  expect((await photo(c, Buffer.from('GIF89a....'))).status).toBe(415)
  expect((await photo(c, Buffer.concat([PNG, Buffer.alloc(8 * 1024 * 1024)]))).status).toBe(413)
  expect(c.provider.requests).toHaveLength(1)
  const path = `exercise/${(await tried(c)).id}/talk`
  expect((await c.upload(path, 'audio', Buffer.alloc(10 * 1024 * 1024 + 20_000), 'audio/webm')).status).toBe(413)
  expect(await (await c.upload(path, 'audio', Buffer.alloc(5 * 1024 * 1024), 'audio/webm')).text()).toContain('bonjour')
  c.provider.broken = true
  expect(await code(await photo(c))).toBe('ai_error')
})

test('only valid new exercises are kept, and they are still there after a restart', async () => {
  const dataDir = join(folder(), 'data')
  const c = await make({ ai: true, settings: { dataDir } })
  const bad = template(S, 6, 2)
  bad.hints.idea = 'La réponse est $<<expand(a*(x+b))>>$.'
  c.provider.reply = JSON.stringify({ templates: [template(S, 5, 2), bad, { ...template(S, 7, 1), figure: { points: { A: [0, 0] }, alt: 'x' } }] })
  expect(await c.post('templates/generate', { skill: S })).toMatchObject({ accepted: 1, rejected: 2 })
  expect(c.provider.requests[0].raw).toContain('mistakes')
  const again = await make({ settings: { dataDir } })
  const templates = again.service.packs.templates(S)
  expect(templates).toHaveLength(4)
  expect(again.service.keep(again.service.draw(S, [templates[3]]), 'practice').source).toBe('ai')
})

// ---------------------------------------------------------------- settings

test('the .env file', () => {
  const path = join(folder(), '.env')
  writeFileSync(path, '# c\nTUTOR_API_KEY="sk-x"\nTUTOR_BASE_URL=https://h/v1/\nTUTOR_MODEL=m # note\nPORT=\n')
  const env = {}
  loadEnv(path, env)
  const s = readSettings(env)
  expect(s.jobs.tutor).toMatchObject({ model: 'm', baseUrl: 'https://h/v1', apiKey: 'sk-x' })
  expect(s.port).toBe(8000)
})

test('one key switches everything on, and never goes to another provider', () => {
  const s = readSettings({ OPENROUTER_API_KEY: 'sk-SECRET', GENERATE_MODEL: 'off', TTS_MODEL: 'google/x-tts' })
  expect(s.jobs.tutor!.baseUrl).toBe('https://openrouter.ai/api/v1')
  expect(s.jobs.vision!.model).toContain('deepseek')
  expect(s.jobs.speech!.model).toContain('whisper')
  expect(s.jobs.tts!.model).toBe('google/x-tts')
  expect(s.jobs.generate).toBeUndefined()
  expect(readSettings({}).jobs).toEqual({})
  expect(readSettings({ OPENROUTER_API_KEY: 'sk-SECRET', TUTOR_BASE_URL: 'https://other.invalid/v1', TUTOR_MODEL: 'm' }).jobs.tutor).toBeUndefined()
})

// ---------------------------------------------------------------- voice

const PHRASES = loadPhrases(CONTENT)
/** The app as it runs with only the OpenRouter key filled in */
const oneKey = async (env = {}, provider = new Provider()) => {
  const s = readSettings({ OPENROUTER_API_KEY: 'sk-SECRET', ...env })
  const c = await make({ provider, settings: { jobs: s.jobs, speechCompare: s.speechCompare } })
  c.service.phrases = PHRASES
  return c
}
const talk = async (c: App, ex: Any, audio = 'abc') => {
  const r = await c.upload(`exercise/${ex.id}/talk`, 'audio', audio, 'audio/webm;codecs=opus')
  return (await r.text()).trim().split('\n').map((l) => JSON.parse(l) as Any)
}

test('requests sent to OpenRouter', async () => {
  const c = await oneKey()
  const ex = await tried(c)
  c.provider.reply = 'شوف الـ facteur'
  c.provider.usage = { prompt_tokens: 500, completion_tokens: 50, cost: 0.0001 }
  expect((await ask(c, ex, 'ما فهمتش')).by).toBe('ai')
  await c.upload('darija/d01', 'audio', 'abc', 'audio/webm;codecs=opus')
  const sound = await c.call('/api/say', { method: 'POST', body: JSON.stringify({ text: 'شوف' }) })
  expect(sound.headers.get('content-type')).toBe('audio/wav')
  expect((await sound.arrayBuffer()).byteLength).toBe(48044)
  const [chat, heard, said] = c.provider.requests.map((r) => r.body)
  for (const body of [chat, heard, said]) expect(body.provider).toMatchObject({ zdr: true, sort: 'latency' })
  expect(chat).toMatchObject({ stream: true, reasoning: { enabled: false } })
  expect(chat.messages[0].content).toContain('darija marocaine')
  expect(heard).toMatchObject({ language: 'ar', input_audio: { data: 'YWJj', format: 'webm' } })
  expect(said).toMatchObject({ voice: 'default', response_format: 'pcm' })
  // the real cost when given; estimates for listening (flat) and speaking (3 characters at 1 dollar per million)
  expect(c.service.ai.monthCost()).toBeCloseTo(0.0001 + 0.001 + 0.000003, 9)
})

test('the live voice: heard, then each sentence with its sound, in order', async () => {
  const c = await oneKey()
  const ex = await tried(c)
  c.provider.heard = 'ما فهمتش'
  c.provider.reply = ['شوف مزيان الـ facteur. ', 'شنو خاصك ', 'تضرب فيه دابا؟']
  let n = 0
  c.provider.sound = () => { // each sound has its own length, so that the order shows
    n++
    return new Response(Buffer.alloc(1000 * n), { headers: { 'content-type': 'audio/pcm' } })
  }
  const events = await talk(c, ex)
  expect(events[0]).toEqual({ type: 'heard', text: 'ما فهمتش' })
  expect(events.filter((e) => e.type === 'say').map((e) => e.text)).toEqual(['شوف مزيان الـ facteur.', 'شنو خاصك تضرب فيه دابا؟'])
  expect(events.filter((e) => e.type === 'sound').map((e) => Buffer.from(e.wav, 'base64').length)).toEqual([1044, 2044])
  expect(events.find((e) => e.type === 'done')).toMatchObject({ by: 'ai', reply: 'شوف مزيان الـ facteur. شنو خاصك تضرب فيه دابا؟' })
  expect(c.provider.requests[1].body.messages[0].content).toContain('lue à voix haute')
})

test('the live voice never says the result, and answers distress without AI', async () => {
  const c = await oneKey()
  const ex = await tried(c)
  const { a, b } = stored(c, ex).params as Any
  c.provider.reply = `C'est $${a}x+${a * b}$, voilà.`
  expect(JSON.stringify(await talk(c, ex))).not.toContain(`${a}x+${a * b}`)
  expect(c.provider.requests.filter((r) => r.path.endsWith('/speech')).map((r) => r.body.input).join()).toContain('Que fait le facteur')
  c.provider.requests.length = 0
  c.provider.heard = 'بغيت نموت'
  expect((await talk(c, ex)).find((e) => e.type === 'say').text).toBe(tutor.DISTRESS_REPLY)
  expect(c.provider.requests.map((r) => r.path).filter((p) => p.endsWith('/completions'))).toEqual([])
})

test('the live voice when something is missing', async () => {
  const c = await oneKey()
  const fresh = await start(c, S)
  expect((await talk(c, fresh)).at(-1)).toMatchObject({ type: 'error', code: 'attempt_first' })
  const ex = await tried(c)
  c.provider.sound = () => Response.json({ error: 'no' }) // the voice is broken: the text still comes
  const events = await talk(c, ex)
  expect(events.map((e) => e.type)).toEqual(['heard', 'say', 'done'])
  c.provider.heard = ''
  expect((await talk(c, ex)).at(-1)).toMatchObject({ type: 'error', code: 'silence' })
  expect((await c.upload('exercise/zzz/talk', 'audio', 'abc', 'audio/webm')).status).toBe(404)
  c.provider.broken = true
  expect(await code(await c.upload(`exercise/${ex.id}/talk`, 'audio', 'abc', 'audio/webm'))).toBe('ai_error')
})

test('waiting sounds are made once; the voice can be off or broken', async () => {
  const c = await oneKey()
  const { sounds } = await c.get('waiting-sounds')
  expect(sounds).toHaveLength(3)
  await c.get('waiting-sounds')
  expect(c.provider.requests).toHaveLength(3)
  expect(await c.status('say', { text: 'x'.repeat(901) })).toBe(422)
  c.provider.sound = () => Response.json({ error: 'no' })
  expect(await c.status('say', { text: 'x' })).toBe(502)
  expect(await (await make()).status('say', { text: 'x' })).toBe(503)
})

test('the Darija page scores each listening model', async () => {
  const c = await oneKey({ SPEECH_COMPARE: 'openai/whisper-large-v3' })
  expect((await c.get('darija')).phrases).toHaveLength(20)
  const say = PHRASES.find((p) => p.id === 'd01')!.say
  const { send } = c.provider
  c.service.ai.send = (async (url: Any, init: Any) => {
    c.provider.heard = init.body.includes('turbo') ? say : 'مرحبا'
    return send(url, init)
  }) as typeof fetch
  const { results } = (await (await c.upload('darija/d01', 'audio', 'abc', 'audio/webm')).json()) as Any
  expect(results.map((r: Any) => [r.ok, r.wrong])).toEqual([[true, 0], [false, 1]])
  expect((await c.upload('darija/zz', 'audio', 'abc', 'audio/webm')).status).toBe(404)
})

test.each(PHRASES.map((p) => [p.id, p] as const))('phrase %s is understood as written', (_, p) => {
  expect(score(p, p.say)).toMatchObject({ wrong: 0, ok: true, missing: [] })
  expect(score(p, '').ok).toBe(false)
  expect(tutor.isDistress(p.say) || tutor.isDistress(p.latin)).toBe(false)
})

test('other spellings are accepted; replies that are not Darija are reported', () => {
  const p = PHRASES.find((x) => x.id === 'd08')!
  expect(score(p, 'x كتساوي ناقص 3').ok && score(p, 'اكس كتساوي ناقص تلاتة').ok).toBe(true)
  expect(score(p, 'اكس كتساوي تلاتة').missing).toEqual(['ناقص'])
  expect(warnings('شوف مزيان الـ facteur اللي قدام. شنو خاصك تضرب فيه؟')).toEqual([])
  expect(warnings('Regarde le facteur devant la parenthèse.').length).toBeGreaterThan(0)
  expect(warnings('ماذا يجب عليك أن تفعل الآن؟').join()).toContain('ماذا')
})
