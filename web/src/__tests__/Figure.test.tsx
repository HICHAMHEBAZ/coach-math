import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { Figure } from '../components/Figure'

afterEach(cleanup)

const figure = {
  points: { A: [0, 0], B: [4, 0], C: [0, 3], D: [2, 0] } as Record<string, [number, number]>,
  segments: [
    { from: 'A', to: 'B', label: '$4$' },
    { from: 'B', to: 'C', label: '$\\sqrt{25}$', style: 'dashed' as const },
  ],
  right_angles: [['B', 'A', 'C'] as [string, string, string]],
  circles: [{ center: 'A', through: 'B' }],
  hidden_labels: ['D'],
  alt: 'Triangle ABC rectangle en A',
}

test('draws an accessible figure with y pointing up', () => {
  const { container } = render(<Figure figure={figure} />)
  expect(screen.getByRole('img', { name: figure.alt })).toBeTruthy()
  const texts = [...container.querySelectorAll('text')].map((t) => t.textContent)
  expect(texts).toEqual(expect.arrayContaining(['4', '√25', 'A', 'B', 'C']))
  expect(texts).not.toContain('D')
  const [ab, bc] = container.querySelectorAll('line')
  expect(Number(bc.getAttribute('y2'))).toBeLessThan(Number(ab.getAttribute('y1')))
  expect(bc.getAttribute('stroke-dasharray')).toBeTruthy()
  expect(container.querySelector('polyline')).toBeTruthy()
})

test('keeps the whole circle inside the view box', () => {
  const { container } = render(<Figure figure={figure} />)
  const [, , width, height] = container.querySelector('svg')!.getAttribute('viewBox')!.split(' ').map(Number)
  const circle = container.querySelector('circle.figure-line')!
  const [cx, cy, r] = ['cx', 'cy', 'r'].map((a) => Number(circle.getAttribute(a)))
  expect(cx - r).toBeGreaterThanOrEqual(0)
  expect(cx + r).toBeLessThanOrEqual(width)
  expect(cy + r).toBeLessThanOrEqual(height)
})
