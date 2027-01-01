import { describe, expect, it, test } from 'vitest'
import { check, equal, parseLatex, ParseError, type Field } from '../maths/check.ts'
import { evaluateExpr } from '../maths/dsl.ts'

const fast = <T>(run: () => T): T => {
  const start = performance.now()
  const out = run()
  expect(performance.now() - start).toBeLessThan(1000)
  return out
}

test.each([
  ['\\frac{1}{2}', '1/2'], ['\\frac12', '1/2'], ['\\dfrac{1}{2}', '1/2'], ['1/2', '1/2'], ['1\\div2', '1/2'], ['1÷2', '1/2'], ['1:2', '1/2'],
  ['\\sqrt2', 'sqrt(2)'], ['\\sqrt{2}', 'sqrt(2)'], ['sqrt(2)', 'sqrt(2)'], ['3\\sqrt2', '3*sqrt(2)'], ['\\sqrt[3]{8}', '2'],
  ['\\left(x+1\\right)', 'x+1'], ['2\\cdot3', '6'], ['2\\times3', '6'], ['2×3', '6'], ['3*x^2', '3*x**2'], ['3{,}5', '7/2'], ['3,5', '7/2'],
  ['3.5', '7/2'], ['−4', '-4'], ['x^{2}', 'x**2'], ['x²', 'x**2'], ['(2x+3)(2x-3)', '4*x**2-9'], ['\\mathrm{x}+1', 'x+1'], ['2\\pi', '2*pi'],
  ['x\\,+\\;1', 'x+1'], ['-x^2', '-x**2'], ['[x+1]^2', '(x+1)**2'], ['6{,}02\\times10^{-3}', '602/100000'],
])('reads %s', (src, value) => expect(equal(parseLatex(src), evaluateExpr(value))).toBe(true))

test.each([
  '', '\\placeholder{}', 'x+\\placeholder{}', '2+', '(x+1', 'x^{51}', 'x^{-51}', '9^{9^9}', '9^9^9', '((9^{50})^{50})^{50}', 'x'.repeat(201),
  "__import__('os')", '\\frac{1}{0}', '2 3', '\\sin 3', 'x!', '2^x', '-'.repeat(200) + '1', '('.repeat(100) + ')'.repeat(100), '2\\frac{1}{2}',
  '((x^{50})^{50})',
])('refuses %s', (src) => fast(() => expect(() => parseLatex(src)).toThrow(ParseError)))

const field = (answer: unknown, extra: Partial<Field> = {}): Field => ({ id: 'r', type: 'expression', answer, mistakes: [], ...extra })
const OK = [true, null]
const WRONG = [false, null]
const FORM = [false, 'forme']
const judge = (f: Field, given: unknown) => {
  const v = fast(() => check(f, given))
  return [v.correct, v.reason]
}

test.each([
  ['x**2+6*x+9', 'expanded', 'x^2+6x+9', OK],
  ['x**2+6*x+9', 'expanded', '9+6x+x^{2}', OK],
  ['x**2+6*x+9', 'expanded', '(x+3)^2', FORM],
  ['x**2+6*x+9', 'expanded', 'x^2+3x+3x+9', FORM],
  ['x**2+6*x+9', 'expanded', 'x^2+9', WRONG],
  ['3*x**2', 'expanded', '3x\\cdot x', FORM],
  ['x**2/2 - 3*x/4', 'expanded', '\\frac{x^2}{2}-\\frac34x', OK],
  ['4*x+12', 'factored', '2(2x+6)', OK],
  ['4*x+12', 'factored', '4(x+3)', OK],
  ['4*x+12', 'factored', '4x+12', FORM],
  ['4*x+12', 'factored', '1(4x+12)', FORM],
  ['x**2+3*x+2', 'factored', 'x(x+3)+2', FORM],
  ['x**2+6*x+9', 'factored', '(x+3)^2', OK],
  ['4*x**2-9', 'factored', '(2x+3)(2x-3)', OK],
  ['5*sqrt(2)', 'simplified_root', '5\\sqrt2', OK],
  ['5*sqrt(2)', 'simplified_root', '\\sqrt{50}', FORM],
  ['3+2*sqrt(5)', 'simplified_root', '3+2\\sqrt{5}', OK],
  ['2*sqrt(2)', 'simplified_root', '\\sqrt2+\\sqrt2', FORM],
  ['1/2', 'irreducible', '\\frac12', OK],
  ['1/2', 'irreducible', '\\frac{2}{4}', FORM],
  ['1/2', 'irreducible', '0,5', FORM],
  ['-1/2', 'irreducible', '-\\frac{1}{2}', OK],
  ['4', 'irreducible', '4', OK],
  ['4', 'irreducible', '2+2', FORM],
  ['sqrt(3)/3', 'rational_denominator', '\\frac{\\sqrt3}{3}', OK],
  ['sqrt(3)/3', 'rational_denominator', '\\frac{1}{\\sqrt3}', FORM],
  ['sqrt(5)+2', 'rational_denominator', '\\frac{1}{\\sqrt5-2}', FORM],
  ['sqrt(5)+2', null, '\\frac{1}{\\sqrt5-2}', OK],
  ['32000', 'scientific', '3{,}2\\times10^4', OK],
  ['32000', 'scientific', '32\\times10^3', FORM],
  ['32000', 'scientific', '32000', FORM],
  ['128', 'power', '2^7', OK],
  ['128', 'power', '2^3\\times2^4', FORM],
  ['128', 'power', '128', FORM],
  ['x**5', 'power', 'x^{5}', OK],
  ['1/2', null, '0.5', OK],
  ['sqrt(3)/2', null, '\\frac{\\sqrt{3}}{2}', OK],
  ['sqrt(2)-1', null, '\\sqrt{3-2\\sqrt2}', OK],
  ['sqrt(2)', null, '1,41421356237', WRONG],
  ['2', null, '(\\sqrt3+1)(\\sqrt3-1)', OK],
])('%s (%s) against %s', (answer, form, given, expected) => expect(judge(field(answer, { form }), given)).toEqual(expected))

describe('check', () => {
  it('says when the answer cannot be read', () => {
    for (const given of ['2+', '', null]) expect(judge(field('2'), given)).toEqual([false, 'illisible'])
  })
  it('rejects a huge expansion quickly', () => {
    expect(judge(field('x**2'), '(x+1)^{50}(x+2)^{50}(x+3)^{50}')).toEqual(WRONG)
    expect(judge(field('x**2'), '\\sqrt{2+\\sqrt{3+\\sqrt{5+\\sqrt{7+x}}}}+\\frac{1}{\\sqrt{x+\\sqrt{2+x}}}')).toEqual(WRONG)
    expect(judge(field('1'), '\\frac{1}{\\sqrt2+\\sqrt3+\\sqrt5+\\sqrt7+\\sqrt{11}}')).toEqual(WRONG)
  })
  it('recognises a known mistake, and plain numbers', () => {
    const m = { when: 'x**2+9', tag: 'double-produit', say: 'Il manque $6x$.' }
    expect(check(field('x**2+6*x+9', { form: 'expanded', mistakes: [m] }), 'x^2+9')).toEqual({ correct: false, reason: null, mistake: m })
    expect(judge(field('5', { type: 'number' }), 'x=5')).toEqual(OK)
    expect(judge(field('sqrt(2)', { type: 'number', tolerance: 0.01 }), '1,41')).toEqual(OK)
    expect(judge(field('sqrt(2)', { type: 'number', tolerance: 0.01 }), '1,5')).toEqual(WRONG)
  })
  it('handles sets, choices and orders', () => {
    const s = field(['3', '-3'], { type: 'set' })
    for (const given of ['3;-3', '-3 et 3', '3\\text{ et }-3', '\\left\\{-3;3\\right\\}']) expect(judge(s, given)).toEqual(OK)
    expect(judge(s, '3')[0]).toBe(false)
    expect(judge(s, '3;3')[0]).toBe(false)
    expect(judge(s, '3;')[1]).toBe('illisible')
    const c = field(1, { type: 'choice', options: ['a', 'b'], mistakes: [{ when: 0, tag: 't', say: 's' }] })
    expect(judge(c, 1)).toEqual(OK)
    expect(check(c, 0).mistake?.tag).toBe('t')
    expect(judge(c, 'zz')[1]).toBe('illisible')
    const o = field([0, 1, 2], { type: 'order', options: ['a', 'b', 'c'] })
    expect(judge(o, [0, 1, 2])).toEqual(OK)
    expect(judge(o, [1, 0, 2])[0]).toBe(false)
    expect(judge(o, [0, 1])[1]).toBe('illisible')
  })
  it.each(['-\\sqrt{5};\\sqrt{5}', '\\sqrt{5} et -\\sqrt{5}', 'S=\\{-\\sqrt{5};\\sqrt{5}\\}', '{-\\sqrt{5};\\sqrt{5}}', '\\left\\{-\\sqrt{5};\\sqrt{5}\\right\\}'])(
    'reads the set %s', (text) => expect(judge(field(['sqrt(5)', '-sqrt(5)'], { type: 'set' }), text)).toEqual(OK))
})
