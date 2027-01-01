import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { check } from '../maths/check.ts'
import { canonicalInput, draw, loadPacks, parseTemplate, validateTemplate } from '../packs.ts'
import { Rng } from '../rng.ts'
import { CONTENT } from '../settings.ts'
import { validateFiles } from '../validate.ts'
import { folder, type Any } from './fakes.ts'

const SAMPLE = join(CONTENT, 'packs', '3AC-C01.2.yaml')
const field: Any = {
  id: 'r', label: '', type: 'expression', answer: 'expand((x+a)*(x+b))', form: 'expanded',
  mistakes: [{ when: 'x**2+a*b', tag: 't', say: 'Il manque $<<a+b>>x$.' }],
}
const BASE: Any = {
  id: '3AC-C01.2-t9', level: 1, params: { a: { range: [2, 6] }, b: { choices: [3, 5, 7] } }, statement: 'Développe : $(x+<<a>>)(x+<<b>>)$', fields: [field],
  hints: { question: 'Que veux-tu ?', idea: 'Distribue.', method: 'Quatre produits.', first_line: '$x^2+<<a>>x$' },
  solution: ['$x^2+<<a>>x+<<b>>x+<<a*b>>$', '$x^2+<<a+b>>x+<<a*b>>$'],
}
const problems = (change: Any) => validateTemplate({ ...BASE, ...change }, 5).join(' | ')
const withField = (change: Any) => problems({ fields: [{ ...field, ...change }] })

test('a real pack: clean, drawn, and its own answers are right', () => {
  const { templates } = loadPacks(join(CONTENT, 'packs')).get('3AC-C01.2')!
  expect(new Set(templates.map((t) => t.level))).toEqual(new Set([1, 2, 3]))
  for (const t of templates) {
    expect(validateTemplate(t, 20)).toEqual([])
    const ex = JSON.parse(JSON.stringify(draw(t, new Rng(1)))) as ReturnType<typeof draw>
    expect(JSON.stringify(ex.fields)).not.toContain('<<')
    for (const f of ex.fields) expect(check(f, canonicalInput(f)).correct).toBe(true)
  }
  expect(draw(templates[0], new Rng(5))).toEqual(draw(templates[0], new Rng(5)))
})

test('constraints are respected, or given up on', () => {
  expect(draw(parseTemplate({ ...BASE, constraints: ['a == 2'] }, '3AC-C01.2'), new Rng(0)).params.a).toBe(2)
  expect(problems({ constraints: ['a > 100'] })).toContain('contraintes')
})

test('mistakes in a template are found', () => {
  expect(problems({})).toBe('')
  expect(validateTemplate({ ...BASE, id: '9ZZ-t1' }, 1, ['3AC-C01.2']).join()).toContain('skill')
  expect(withField({ bad: 1 })).toContain('bad')
  expect(withField({ type: 'essay' })).toContain('type')
  expect(withField({ form: 'tidy' })).toContain('forme')
  expect(withField({ form: 'factored', answer: 'x**2+a', mistakes: [] })).toContain('propre vérification')
  expect(withField({ mistakes: [{ when: 'x**2+(a+b)*x+a*b', tag: 't', say: 's' }] })).toContain('égale à la réponse')
  expect(problems({ hints: { ...BASE.hints, idea: "C'est $x^2+<<a+b>>x+<<a*b>>$." } })).toContain('indice')
  expect(problems({ statement: '<<a' })).toContain('<<')
  expect(problems({ statement: '$\\frac{1}{2$' })).toContain('accolades')
  expect(problems({ solution: ['une ligne'] })).toContain('solution')
  expect(problems({ figure: { points: { A: [0, 0] }, segments: [{ from: 'A', to: 'Z' }], alt: 'x' } })).toContain('figure')
})

test.each<Any>([
  { derived: { n: "__import__('os')" } }, { derived: { n: '9**9**9' } }, { derived: { n: "'a'*10**9" } },
  { constraints: ["__import__('os').system('x')"] }, { constraints: ['process.exit(1)'] }, { statement: '<<9**9**9>>' },
  { derived: Object.fromEntries(Array.from({ length: 25 }, (_, i) => ['d' + i, i ? `d${i - 1}*d${i - 1}` : '99'])) },
  { params: { a: { range: [0, 1e30] }, b: { choices: [1] } } }, { params: { a: { choices: Array(10000).fill(1) }, b: { choices: [1] } } },
  { statement: 'x'.repeat(100_000) }, { figure: { points: { A: ['9**9**9', 0] }, alt: 'x' } }, { derived: { constructor: '1' } },
])('a hostile template is refused quickly %#', (change) => {
  const t = performance.now()
  expect(problems(change)).not.toBe('')
  expect(performance.now() - t).toBeLessThan(5000)
})

test.each<Any>([null, [], 'x', { id: 3 }, { ...BASE, fields: 'r' }, { ...BASE, params: [1] }, { ...BASE, fields: [null] }, { ...BASE, hints: [] }])(
  'garbage is reported, not thrown %#', (data) => expect(validateTemplate(data, 1).length).toBeGreaterThan(0))

test('missing and broken files are tolerated', () => {
  expect(loadPacks(join(folder(), 'nowhere')).packs.size).toBe(0)
  const dir = folder()
  const bad = join(dir, 'bad.yaml')
  writeFileSync(bad, 'skill: [')
  expect(loadPacks(dir).problems).toHaveLength(1)
  expect(validateFiles([SAMPLE]).lines).toEqual([])
  expect(validateFiles([bad]).lines.join()).toContain('bad.yaml')
})
