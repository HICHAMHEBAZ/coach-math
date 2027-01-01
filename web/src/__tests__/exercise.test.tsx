import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { mockFetch, resetMock } from '../mock'
import { ExercisePage } from '../pages/ExercisePage'

// MathLive needs a real browser; a plain input stands in for it.
vi.mock('../components/MathInput', () => ({
  MathInput: (p: { id: string; value: string; onChange: (v: string) => void }) => (
    <input id={p.id} data-testid="answer" value={p.value} onChange={(e) => p.onChange(e.target.value)} />
  ),
}))

beforeEach(() => {
  resetMock()
  sessionStorage.clear()
  vi.stubGlobal('fetch', (path: string, init: RequestInit) => mockFetch(path, init))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('wrong answer, hint, then right answer', async () => {
  render(
    <MemoryRouter initialEntries={['/exercice/c012-1']}>
      <Routes><Route path="/exercice/:id" element={<ExercisePage />} /></Routes>
    </MemoryRouter>,
  )

  const input = await screen.findByTestId('answer')
  const hint = screen.getByRole('button', { name: 'Voir un indice' }) as HTMLButtonElement
  expect(hint.disabled).toBe(true)
  expect(screen.getByText(/Essaie d’abord/)).toBeTruthy()

  fireEvent.change(input, { target: { value: '4x^2+9' } })
  fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }))
  expect(await screen.findByText(/Il manque le double produit/)).toBeTruthy()
  expect(screen.getByRole('list', { name: 'Tes réponses' }).textContent).toContain('faux')

  await waitFor(() => expect(hint.disabled).toBe(false))
  expect(hint.className).toContain('btn-next')
  fireEvent.click(hint)
  expect(await screen.findByText(/Quelle identité remarquable/)).toBeTruthy()

  fireEvent.change(input, { target: { value: '4x^{2}+12x+9' } })
  fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }))
  expect(await screen.findByText('Juste. Ta réponse est correcte.')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Exercice suivant' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Vérifier' })).toBeNull()
})
