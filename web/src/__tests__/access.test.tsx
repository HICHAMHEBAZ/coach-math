import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, test, vi } from 'vitest'
import App from '../App'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('a published app asks for the code, then opens', async () => {
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    const code = (init.headers as Record<string, string> | undefined)?.['X-Access']
    if (code === encodeURIComponent('été-2027')) {
      return Response.json({ chapters: [], skills: [], today: { kind: 'normal', reviews: 0, proposals: [] }, ai: {}, week: { attempts: 0, corrected: 0, reviews: 0, days: 0 }, storage: 'ok' })
    }
    return Response.json({ error: { code: 'access', message: code ? 'Ce n’est pas le bon code.' : 'Code d’accès demandé.' } }, { status: 401 })
  })
  render(<App />)
  const box = await screen.findByLabelText('Code d’accès')
  fireEvent.change(box, { target: { value: 'faux' } })
  fireEvent.click(screen.getByText('Entrer'))
  await screen.findByText('Ce n’est pas le bon code.')
  fireEvent.change(box, { target: { value: 'été-2027' } })
  fireEvent.click(screen.getByText('Entrer'))
  await screen.findByRole('heading', { name: 'Aujourd’hui' })
})
