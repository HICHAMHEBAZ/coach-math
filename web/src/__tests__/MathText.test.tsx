import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { MathText } from '../components/MathText'

afterEach(cleanup)

test('renders text with inline maths through KaTeX', () => {
  const { container } = render(<MathText text="Calcule $x^2$ puis $2{,}5$." />)
  expect(container.querySelectorAll('.katex')).toHaveLength(2)
  expect(container.textContent).toContain('Calcule ')
})

test('renders **bold**, also around maths, and leaves a lone pair of asterisks', () => {
  const { container } = render(<MathText text="Le **double produit** et **le carré de $a$**, pas ** seul." />)
  const strong = container.querySelectorAll('strong')
  expect(strong).toHaveLength(2)
  expect(strong[0].textContent).toBe('double produit')
  expect(strong[1].querySelector('.katex')).toBeTruthy()
  expect(container.textContent).toContain('pas ** seul.')
})

test('never turns source strings into markup', () => {
  const { container } = render(<MathText text={'**<img src=x onerror=alert(1)>** $\\href{javascript:alert(1)}{a}$ $<b>$'} />)
  expect(container.querySelector('img, a, b')).toBeNull()
})

test('does not throw on broken LaTeX', () => {
  expect(() => render(<MathText text="$\\frac{1}{$" />)).not.toThrow()
})
