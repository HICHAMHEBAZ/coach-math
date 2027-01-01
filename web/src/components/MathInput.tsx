import { useEffect, useRef, useState } from 'react'
import type { MathfieldElement, VirtualKeyboardLayout } from 'mathlive'
import { Skeleton } from './Skeleton'
import './MathInput.css'

type Props = {
  id: string
  labelledBy: string
  label: string
  value: string
  onChange: (latex: string) => void
  onSubmit?: () => void
}

const LAYOUT: VirtualKeyboardLayout = {
  label: 'Maths',
  rows: [
    ['x', 'y', { latex: 'a' }, '[separator-5]', '7', '8', '9', { latex: '\\frac{#@}{#?}' }],
    ['b', '(', ')', '[separator-5]', '4', '5', '6', { latex: '\\times' }],
    [{ latex: '#@^{2}' }, { latex: '#@^{#?}' }, { latex: '\\sqrt{#0}' }, '[separator-5]', '1', '2', '3', '-'],
    [{ label: ';', insert: ';' }, '\\pi', '=', '[separator-5]', '0', { label: ',', insert: '{,}' }, '[backspace]', '+'],
    ['[left]', '[right]', '[hide-keyboard]', { label: 'Valider', command: 'commit', class: 'action', width: 2 }],
  ],
}

let setup: Promise<typeof import('mathlive')> | undefined

function loadMathLive() {
  setup ??= Promise.all([import('mathlive'), import('mathlive/fonts.css')]).then(([ml]) => {
    // Fonts come from the bundle (fonts.css); no CDN, no sounds.
    ml.MathfieldElement.fontsDirectory = null
    ml.MathfieldElement.soundsDirectory = null
    ml.MathfieldElement.decimalSeparator = ','
    ml.MathfieldElement.locale = 'fr'
    const keyboard = window.mathVirtualKeyboard
    keyboard.layouts = [LAYOUT]
    keyboard.editToolbar = 'none'
    keyboard.addEventListener('geometrychange', () => {
      const height = keyboard.boundingRect.height
      document.documentElement.style.setProperty('--kbd-h', `${height}px`)
      if (height > 0) document.activeElement?.scrollIntoView?.({ block: 'center' })
    })
    return ml
  })
  return setup
}

export function MathInput({ id, labelledBy, label, value, onChange, onSubmit }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const field = useRef<MathfieldElement | null>(null)
  const latest = useRef({ value, onChange, onSubmit })
  const [status, setStatus] = useState<'loading' | 'ready' | 'plain'>('loading')

  useEffect(() => {
    latest.current = { value, onChange, onSubmit }
    const mf = field.current
    if (mf && mf.value !== value) mf.setValue(value, { silenceNotifications: true })
  })

  useEffect(() => {
    let live = true
    loadMathLive().then(
      (ml) => {
        if (!live || !host.current) return
        const mf = new ml.MathfieldElement()
        mf.id = id
        mf.setAttribute('aria-labelledby', labelledBy)
        mf.setAttribute('aria-label', label)
        mf.smartFence = true
        host.current.replaceChildren(mf)
        mf.menuItems = []
        mf.value = latest.current.value
        mf.addEventListener('input', () => latest.current.onChange(mf.value))
        // Physical Enter and the keyboard's "Valider" key both arrive as a line break.
        mf.addEventListener('beforeinput', (event) => {
          if ((event as InputEvent).inputType !== 'insertLineBreak') return
          event.preventDefault()
          latest.current.onChange(mf.value)
          latest.current.onSubmit?.()
        })
        field.current = mf
        setStatus('ready')
      },
      () => live && setStatus('plain'),
    )
    return () => {
      live = false
      field.current?.remove()
      field.current = null
      window.mathVirtualKeyboard?.hide()
    }
  }, [id, labelledBy, label])

  if (status === 'plain') {
    return (
      <input id={id} aria-labelledby={labelledBy} value={value} autoCapitalize="off" spellCheck={false}
        onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onSubmit?.()} />
    )
  }
  return (
    <div className="math-input">
      <div ref={host} onClick={() => field.current?.focus()} />
      {status === 'loading' && <Skeleton lines={1} label="Chargement du clavier de maths…" />}
    </div>
  )
}
