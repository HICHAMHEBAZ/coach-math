import { useRef, useState } from 'react'
import './Cropper.css'

/** Crop rectangle as fractions of the picture. */
export type Crop = { x: number; y: number; w: number; h: number }

const MIN = 0.1
const STEP = 0.02
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se'

function apply(c: Crop, handle: Handle, dx: number, dy: number): Crop {
  if (handle === 'move') return { ...c, x: clamp(c.x + dx, 0, 1 - c.w), y: clamp(c.y + dy, 0, 1 - c.h) }
  let { x, y } = c
  let right = c.x + c.w
  let bottom = c.y + c.h
  if (handle.includes('w')) x = clamp(x + dx, 0, right - MIN)
  else right = clamp(right + dx, x + MIN, 1)
  if (handle.includes('n')) y = clamp(y + dy, 0, bottom - MIN)
  else bottom = clamp(bottom + dy, y + MIN, 1)
  return { x, y, w: right - x, h: bottom - y }
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP],
}

const CORNERS: [Exclude<Handle, 'move'>, string][] = [
  ['nw', 'Coin en haut à gauche'], ['ne', 'Coin en haut à droite'],
  ['sw', 'Coin en bas à gauche'], ['se', 'Coin en bas à droite'],
]

export function Cropper({ src, crop, onChange, imageRef }: {
  src: string
  crop: Crop
  onChange: (next: (c: Crop) => Crop) => void
  imageRef: React.Ref<HTMLImageElement>
}) {
  const box = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ handle: Handle; x: number; y: number } | null>(null)

  const events = (handle: Handle) => ({
    onPointerDown(e: React.PointerEvent<HTMLElement>) {
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.focus()
      e.currentTarget.setPointerCapture(e.pointerId)
      setDrag({ handle, x: e.clientX, y: e.clientY })
    },
    onPointerMove(e: React.PointerEvent) {
      if (drag?.handle !== handle || !box.current) return
      const size = box.current.getBoundingClientRect()
      onChange((c) => apply(c, handle, (e.clientX - drag.x) / size.width, (e.clientY - drag.y) / size.height))
      setDrag({ handle, x: e.clientX, y: e.clientY })
    },
    onPointerUp: () => setDrag(null),
    onPointerCancel: () => setDrag(null),
    onKeyDown(e: React.KeyboardEvent) {
      const move = ARROWS[e.key]
      if (!move) return
      e.preventDefault()
      e.stopPropagation()
      onChange((c) => apply(c, handle, ...move))
    },
  })

  return (
    <div className="cropper" ref={box}>
      <img ref={imageRef} src={src} alt="La photo à recadrer" draggable={false} />
      <div className="crop-area" role="group" tabIndex={0} aria-label="Zone gardée. Flèches pour la déplacer."
        style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }}
        {...events('move')}>
        {CORNERS.map(([handle, label]) => (
          <button key={handle} type="button" className={`crop-handle crop-${handle}`} aria-label={`${label}. Flèches pour ajuster.`} {...events(handle)} />
        ))}
      </div>
    </div>
  )
}
