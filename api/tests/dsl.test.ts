import { describe, expect, it, test } from 'vitest'
import { DSLError, evaluate, evaluateExpr, isExpr, render, toDsl, type Names } from '../maths/dsl.ts'

const key = (src: string, names: Names = {}) => {
  const v = evaluate(src, names)
  return isExpr(v) ? v.key : v
}

describe('pack expressions', () => {
  test.each<[string, string, Names]>([
    ['1/3 + 1/6', '1/2', {}], ['a*x + b', '2*x+3', { a: 2, b: 3 }], ['expand((x+3)**2)', 'x**2+6*x+9', {}], ['sqrt(50)', '5*sqrt(2)', {}],
    ['cos_deg(60)', '1/2', {}], ['0.5 + 0.25', '3/4', {}], ['round_to(2/3, 2)', '67/100', {}],
  ])('%s is exact', (src, same, names) => expect(key(src, names)).toBe(key(same)))
  it('answers yes or no', () => {
    expect(evaluate('gcd(a, 9) == 3 and not a < 0', { a: 6 })).toBe(true)
    expect(evaluate('is_square(49) or int_sqrt(50) == 7')).toBe(true)
    expect(evaluate('1 < 2 < 2')).toBe(false)
  })
  test.each([
    ['signed(3)', '+3'], ['signed(-3)', '-3'], ['paren(-3)', '(-3)'], ['dec(5/2)', '2{,}5'], ['dec(-1/20)', '-0{,}05'], ["term(0, 'x')", '0'],
    ["term(1, 'x')", 'x'], ["term(-1, 'x')", '-x'], ["term(3, 'x')", '3x'], ["sterm(1, 'x')", '+x'], ["sterm(-3, 'x')", '-3x'],
    ['rel(1, 2)', '<'], ['rel(2, 1)', '>'], ['rel(2, 2)', '='],
  ])('%s prints %s', (src, text) => expect(evaluate(src)).toBe(text))
  it('fills texts', () => {
    expect(render('$(<<a>>x+<<b>>)^2$', { a: 2, b: 5 })).toBe('$(2x+5)^2$')
    expect(render('$\\frac{<<a>>}{<<b>>}$', { a: 2, b: 5 })).toBe('$\\frac{2}{5}$')
    expect(render('<<s>>', { s: 'AB' })).toBe('AB')
  })
  test.each([
    "__import__('os')", '().__class__', 'x.__class__', "open('f')", "eval('1')", 'constructor', "toString('a')", '9**9**9', '2**10**9', "'a'*10**9",
    'a*10**9', '[1]*10**9', 'lambda: 1', '[i for i in range(9)]', 'sqrt(x=1)', '((x+1)**50)**50', 'expand((x+y+z+a+b+c)**50)',
    '10**50 * 10**50 * 10**50 * 10**50 * 10**50 * 10**50 * 10**50', '1/0', '-'.repeat(5000) + '1', '('.repeat(500) + '1' + ')'.repeat(500),
    '1 if 1 else 2', "f'{1}'", 'x[0]', '2**x',
  ])('refuses %s', (src) => {
    const start = performance.now()
    expect(() => evaluate(src, { a: 's' })).toThrow(DSLError)
    expect(performance.now() - start).toBeLessThan(1000)
  })
  it('bounds growth through a chain', () => {
    const grow = (src: string, names: Names) => {
      for (let i = 0; i < 60; i++) names.n = evaluate(src, names)
    }
    expect(() => grow('n*n*n', { n: 99 })).toThrow(DSLError)
    expect(() => grow('n*n + n', { n: evaluate('x+1') })).toThrow(DSLError)
  })
  test.each(['x**2 - 3*x/2 + 5', '5*sqrt(2)/3', 'cos_deg(35)', 'pi*4', 'abs(x - 1)', '-7/9', '(x+1)/(x-2)'])(
    '%s survives storage', (src) => expect(key(toDsl(evaluateExpr(src)))).toBe(key(src)))
})
