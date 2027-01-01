// Listens to the coach before the pupil does. Usage: see darija.ts. Real calls, paid.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { AIError, AIOff } from './ai/client.ts'
import { messages } from './ai/tutor.ts'
import { warnings } from './darija.ts'
import type { Field } from './maths/check.ts'
import { Service } from './service.ts'
import { fromEnvironment } from './settings.ts'

const SAY = ['شوف مزيان الـ facteur اللي قدام الـ parenthèse. شنو خاصك تضرب فيه؟',
  'برافو، نسيتي الـ double produit. كان كيتسناك تما، مسكين. عاود شوف السطر الأول.',
  'عاود قرا السؤال بشوية، وقول ليا شنو فهمتي.']

const settings = fromEnvironment()
settings.database = null // a test is not the pupil's work: nothing goes in the database
const service = new Service(settings)
await service.store.ready()

async function ask() {
  const statement = 'Développe et réduis : $(2x+3)^2$'
  const fields = [{ id: 'r', type: 'expression', answer: '4*x**2+12*x+9', form: 'expanded' }] as Field[]
  const asked = service.phrases.slice(0, 12)
  let good = 0
  for (const p of asked) {
    let reply = ''
    for await (const piece of service.ai.chat('tutor', messages({
      statement, attempt: '4x^2+9', text: p.say, step: 2, language: 'darija', tone: 'sarcastic',
    }))) reply += piece
    const found = warnings(reply, fields, statement)
    if (!found.length) good++
    console.log(`\n${p.id} ${p.say}  (${p.fr})\n  -> ${reply.trim()}\n  ${found.length ? 'ATTENTION : ' + found.join(' ; ') : 'ok'}`)
  }
  console.log(`\n${good}/${asked.length} sans alerte. Les alertes sont automatiques : lis les réponses, toi seul sais si la darija est naturelle.`)
}

async function speak(model: string) {
  const folder = join(settings.dataDir, 'darija-voices')
  mkdirSync(folder, { recursive: true })
  const name = (model || settings.jobs.tts?.model || '').split('/').at(-1)!.replaceAll(':', '-')
  for (const [i, text] of SAY.entries()) {
    const path = join(folder, `${name}-${i + 1}.wav`)
    // Gemini's list price, USD per million tokens, for the cost estimate
    writeFileSync(path, await service.ai.speak(text, model, model.includes('gemini') ? [1, 18] : undefined))
    console.log(path)
  }
}

const [what, model = ''] = process.argv.slice(2)
if (what !== 'ask' && what !== 'speak') {
  console.log('node api/darija-check.ts ask | speak [modèle]')
  process.exit(2)
}
const before = service.ai.monthCost()
try {
  await (what === 'ask' ? ask() : speak(model))
} catch (e) {
  if (!(e instanceof AIError)) throw e
  console.error(e instanceof AIOff ? 'IA désactivée : remplis OPENROUTER_API_KEY dans .env (ou le budget du mois est atteint).' : `L'IA a refusé ou n'a pas répondu : ${e.message}`)
  process.exitCode = 1
}
console.log(`Coût : ${(service.ai.monthCost() - before).toFixed(5)} $.`)
await service.store.flush()
