import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import type { Mode } from '../types'
import { errorMessage } from './hooks'

/** Asks the server for a new exercise and opens it. */
export function useStart() {
  const navigate = useNavigate()
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')

  async function start(mode: Mode, skill?: string) {
    setBusy(`${mode}:${skill ?? ''}`)
    setProblem('')
    try {
      const next = await api.newExercise({ mode, skill })
      if ('done' in next) navigate('/', { state: { summary: next.summary } })
      else navigate(`/exercice/${next.id}`)
    } catch (error) {
      setProblem(errorMessage(error))
    }
    setBusy('')
  }

  return { start, busy, problem }
}
