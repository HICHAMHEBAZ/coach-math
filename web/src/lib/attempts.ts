import type { Line } from '../components/Sheet'

// The API keeps no attempt history for the client, so the sheet lives in this tab's session.
const key = (id: string) => `sheet:${id}`

export function readLines(id: string): Line[] {
  try {
    return JSON.parse(sessionStorage.getItem(key(id)) ?? '[]') as Line[]
  } catch {
    return []
  }
}

export function writeLines(id: string, lines: Line[]): void {
  try {
    sessionStorage.setItem(key(id), JSON.stringify(lines))
  } catch {
    // Storage full or blocked: the sheet simply does not survive a reload.
  }
}
