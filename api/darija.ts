// Darija checks: how well the voice is heard, and how the coach answers.
// On the page /test-darija: read the sentences aloud, see the score. In a terminal (real calls, paid):
//   node api/darija-check.ts ask            12 written questions to the coach; prints the answers and warnings
//   node api/darija-check.ts speak [model]  3 spoken sentences saved in data/darija-voices/ to listen to
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { leaks } from './ai/tutor.ts'
import type { Field } from './maths/check.ts'
import { plain, words as unicode } from './unicode.ts'

/** must: for each word that carries the meaning, the accepted spellings */
export type Phrase = { id: string; say: string; latin: string; fr: string; must: string[][] }

export function loadPhrases(content: string): Phrase[] {
  const path = join(content, 'darija', 'phrases.yaml')
  return existsSync(path) ? (parse(readFileSync(path, 'utf8')) as { phrases: Phrase[] }).phrases : []
}

/** Comparable words: same letter shapes, no punctuation, no lone article before a French word */
function words(text: string): string[] {
  const t = plain(text).replaceAll('ث', 'ت').replaceAll('ڤ', 'ف').replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660))
  return (t.match(/-?\d+|\p{L}+/gu) ?? []).filter((w) => w !== 'ال')
}

function distance(a: string[], b: string[]): number {
  const row = [...b.keys(), b.length]
  a.forEach((x, i) => {
    let prev = row[0]
    row[0] = i + 1
    b.forEach((y, j) => {
      const best = Math.min(row[j + 1] + 1, row[j] + 1, prev + Number(x !== y))
      prev = row[j + 1]
      row[j + 1] = best
    })
  })
  return row.at(-1)!
}

/** wrong: share of words wrong, 0 to 1 (spelling counts, so it looks worse than it is).
 *  ok: every word that carries the meaning was heard. This is the one to trust. */
export function score(phrase: Phrase, heard: string) {
  const [want, got] = [words(phrase.say), words(heard)]
  const line = ` ${got.join(' ')} `
  const missing = phrase.must.filter((options) => !options.some((o) => line.includes(` ${words(String(o)).join(' ')} `))).map((o) => String(o[0]))
  return { heard, wrong: Math.round(Math.min(1, distance(want, got) / Math.max(1, want.length)) * 100) / 100, ok: !missing.length, missing }
}

// Words of standard Arabic or Egyptian that Moroccans do not use when speaking
const NOT_DARIJA = unicode('\\b(ماذا|لماذا|كيف|الان|سوف|يجب|ليس|هذه|هذا|الذي|التي|ازاي|عايز|دلوقتي|كده|ايه)\\b', 'g')
const DARIJA = unicode('\\b(شنو|كيفاش|علاش|فين|واش|دابا|ديال|ديالك|هاد|هادي|هادشي|خاص|خاصك|اللي|غادي|مزيان|فاش|باش|حيت|بحال|شوف|جرب|دير|كا\\w+|كت\\w+|كن\\w+|كي\\w+)\\b')

export function warnings(reply: string, fields: Field[] = [], statement = ''): string[] {
  const text = plain(reply.replace(/\$[^$]*\$/g, ' '))
  const count = (p: RegExp, s = text) => s.match(p)?.length ?? 0
  const out: string[] = []
  if (count(/[\u0600-\u06ff]/g) <= count(/[a-z]/g)) out.push("pas assez d'arabe")
  if (!DARIJA.test(text)) out.push('aucun mot de darija reconnu')
  const bad = [...new Set(text.match(NOT_DARIJA) ?? [])].sort()
  if (bad.length) out.push('mots qui ne sont pas de la darija : ' + bad.join(' '))
  if (count(/[.!?؟]+(?:\s|$)/g, reply) > 5) out.push('trop long')
  if (leaks(reply, fields, statement)) out.push('donne la réponse')
  return out
}
