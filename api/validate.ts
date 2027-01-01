// node api/validate.ts [file...]: checks the lesson packs; exit code 1 when something is wrong
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { badBraces, loadFile, packFiles, Packs, strings, validateTemplate } from './packs.ts'
import { CONTENT } from './settings.ts'

export function validateFiles(files: string[]): { lines: string[]; count: number } {
  const skills = (JSON.parse(readFileSync(join(CONTENT, 'skills.json'), 'utf8')).skills as { id: string }[]).map((s) => s.id)
  const lines = new Set<string>()
  let count = 0
  for (const path of files) {
    const loaded = new Packs()
    loadFile(path, loaded)
    const name = path.replace(/.*[\\/]/, '')
    loaded.problems.forEach((p) => lines.add(p.join(': ')))
    for (const pack of loaded.packs.values()) {
      for (const s of strings(pack.lesson)) if (s.includes('<<') || badBraces(s)) lines.add(`${name}: lesson: <<, accolades ou $ incorrects : ${s.slice(0, 60)}`)
      for (const t of pack.templates) {
        count++
        validateTemplate(t, 20, skills).forEach((p) => lines.add(`${name}: ${t.id}: ${p}`))
      }
    }
  }
  return { lines: [...lines], count }
}

if (process.argv[1]?.endsWith('validate.ts')) {
  const { lines, count } = validateFiles(process.argv.length > 2 ? process.argv.slice(2) : packFiles(join(CONTENT, 'packs')))
  lines.forEach((l) => console.log(l))
  console.log(`${count} templates, ${lines.length} problème(s)`)
  process.exitCode = lines.length ? 1 : 0
}
