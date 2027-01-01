import { useRef, useState } from 'react'
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react'
import { MathText } from './MathText'
import { Button } from './Button'
import './fields.css'

/** `value` holds the shown indices of the lines, in the order he arranged them. */
export function OrderField({
  legend, options, value, onChange,
}: { legend: string; options: string[]; value: number[]; onChange: (order: number[]) => void }) {
  const list = useRef<HTMLOListElement>(null)
  const [dragging, setDragging] = useState<number | null>(null)
  const [announce, setAnnounce] = useState('')

  function move(from: number, to: number) {
    if (to < 0 || to >= value.length || to === from) return
    const next = [...value]
    next.splice(to, 0, ...next.splice(from, 1))
    onChange(next)
    setAnnounce(`Ligne placée en position ${to + 1} sur ${value.length}.`)
  }

  function drag(event: React.PointerEvent) {
    if (dragging === null) return
    const from = value.indexOf(dragging)
    const items = Array.from(list.current?.children ?? [])
    const to = items.findIndex((item) => {
      const box = item.getBoundingClientRect()
      return event.clientY >= box.top && event.clientY <= box.bottom
    })
    if (to >= 0) move(from, to)
  }

  return (
    <fieldset>
      <legend className={legend ? undefined : 'sr-only'}>{legend ? <MathText text={legend} /> : 'Mets les lignes dans l’ordre'}</legend>
      <ol ref={list} className="order">
        {value.map((option, i) => (
          <li key={option} className={dragging === option ? 'order-drag' : undefined}>
            <span
              className="order-grip" aria-hidden="true"
              onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); setDragging(option) }}
              onPointerMove={drag}
              onPointerUp={() => setDragging(null)}
              onPointerCancel={() => setDragging(null)}
            >
              <GripVertical size={20} />
            </span>
            <span className="order-text"><MathText text={options[option]} /></span>
            <span className="order-buttons">
              <Button variant="quiet" aria-label={`Monter la ligne ${i + 1}`} aria-disabled={i === 0} onClick={() => move(i, i - 1)}>
                <ArrowUp size={20} aria-hidden="true" />
              </Button>
              <Button variant="quiet" aria-label={`Descendre la ligne ${i + 1}`} aria-disabled={i === value.length - 1} onClick={() => move(i, i + 1)}>
                <ArrowDown size={20} aria-hidden="true" />
              </Button>
            </span>
          </li>
        ))}
      </ol>
      <p className="sr-only" aria-live="polite">{announce}</p>
    </fieldset>
  )
}
