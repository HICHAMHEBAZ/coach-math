import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import './Page.css'

export function Page({
  title, back, wide = false, children,
}: { title: string; back?: { to: string; label: string }; wide?: boolean; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const { key } = useLocation()

  useEffect(() => {
    document.title = `${title} · Au tableau`
  }, [title])

  useEffect(() => {
    // 'default' is the first load: leave the browser's own starting focus alone.
    if (key === 'default') return
    window.scrollTo?.(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [key])

  return (
    <>
      <header className={`page-head ${wide ? 'page-wide' : ''}`}>
        {back && (
          <Link to={back.to} className="page-back">
            <ChevronLeft size={22} aria-hidden="true" />
            <span>{back.label}</span>
          </Link>
        )}
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
      </header>
      <main id="main" className={`page-body ${wide ? 'page-wide' : ''}`}>{children}</main>
    </>
  )
}
