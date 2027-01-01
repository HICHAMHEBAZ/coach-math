import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../api'

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Quelque chose n’a pas marché. Réessaie.'
}

export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [result, setResult] = useState<{ key: string; data?: T; error?: unknown }>({ key: '' })
  const [turn, setTurn] = useState(0)
  const full = `${key}#${turn}`
  useEffect(() => {
    let live = true
    load().then(
      (data) => live && setResult({ key: full, data }),
      (error: unknown) => live && setResult({ key: full, error }),
    )
    return () => {
      live = false
    }
    // `key` stands for every input of `load`.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [full])
  const reload = useCallback(() => setTurn((t) => t + 1), [])
  const ready = result.key === full
  return { data: ready ? result.data : undefined, error: ready ? result.error : undefined, loading: !ready, reload }
}
