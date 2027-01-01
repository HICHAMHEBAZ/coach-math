import type { ButtonHTMLAttributes, Ref } from 'react'
import { Link, type LinkProps } from 'react-router-dom'
import './Button.css'

export type Variant = 'primary' | 'next' | 'secondary' | 'quiet'

export function Button({
  variant = 'secondary', busy = false, className = '', children, disabled, ref, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean; ref?: Ref<HTMLButtonElement> }) {
  return (
    <button type="button" {...rest} ref={ref} className={`btn btn-${variant} ${className}`} disabled={disabled || busy} aria-busy={busy || undefined}>
      {children}
    </button>
  )
}

export function ButtonLink({ variant = 'secondary', className = '', ...rest }: LinkProps & { variant?: Variant }) {
  return <Link {...rest} className={`btn btn-${variant} ${className}`} />
}
