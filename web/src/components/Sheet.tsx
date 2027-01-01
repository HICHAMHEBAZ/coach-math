import type { ReactNode } from 'react'
import { MathText } from './MathText'
import './Sheet.css'

export type Line = { id: number; text: string; correct: boolean; note?: string }

function Mark({ correct }: { correct: boolean }) {
  return (
    <svg className="sheet-mark" width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      {correct ? <path d="M5 15l6 7L23 6" pathLength="1" /> : <path d="M7 7l14 14M21 7L7 21" pathLength="1" />}
    </svg>
  )
}

/** The squared-paper sheet: his past answers in blue ink, corrected in red where they break. */
export function Sheet({ lines, empty = 'Tes réponses s’écriront ici.', children }: { lines: Line[]; empty?: string; children?: ReactNode }) {
  return (
    <div className="sheet">
      {lines.length === 0 && !children && <p className="sheet-empty">{empty}</p>}
      {lines.length > 0 && (
        <ol className="sheet-lines" aria-label="Tes réponses">
          {lines.map((line) => (
            <li key={line.id} className={line.correct ? 'sheet-right' : 'sheet-wrong'}>
              <div className="sheet-answer">
                <span className="sheet-ink"><MathText text={line.text} /></span>
                <Mark correct={line.correct} />
                <span className="sr-only">{line.correct ? 'juste' : 'faux'}</span>
              </div>
              {line.note && <p className="sheet-note"><MathText text={line.note} /></p>}
            </li>
          ))}
        </ol>
      )}
      {children}
    </div>
  )
}
