import type { Answer, Field } from '../types'

/** One sheet line per submitted answer, as he wrote it. */
export function describeAnswer(field: Field, value: Answer, labelled = false): string {
  const prefix = labelled && field.label ? `${field.label} : ` : ''
  if (field.type === 'choice') return prefix + (field.options?.[value as number] ?? '')
  if (field.type === 'order') return prefix + (value as number[]).map((i) => field.options?.[i] ?? '').join(' → ')
  return `${prefix}$${String(value)}$${field.unit ? ` ${field.unit}` : ''}`
}
