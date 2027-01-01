import { memo, type ReactNode } from 'react'
import katex from 'katex'

function render(latex: string): string {
  // KaTeX escapes its input; with trust off it emits no links, classes or scripts from the source.
  // Inline fractions are too small to read on a phone; display style keeps them full size.
  return katex.renderToString(latex.includes('\\frac') ? `\\displaystyle ${latex}` : latex, { throwOnError: false, trust: false, strict: 'ignore', output: 'htmlAndMathml' })
}

/** Text with $maths$ and **bold**. Bold may contain maths; asterisks inside maths are left to KaTeX. */
export const MathText = memo(function MathText({ text }: { text: string }) {
  const tokens = text.split(/(\$[^$]+\$|\*\*)/)
  const marks = tokens.filter((t) => t === '**').length
  let paired = marks - (marks % 2) // a lone "**" stays as written
  const out: ReactNode[] = []
  let bold: ReactNode[] | null = null

  tokens.forEach((token, i) => {
    if (token === '**' && paired > 0) {
      paired -= 1
      if (bold) {
        out.push(<strong key={i}>{bold}</strong>)
        bold = null
      } else bold = []
      return
    }
    const node = i % 2 && token !== '**' ? (
      <span key={i} className="math math-scroll" dangerouslySetInnerHTML={{ __html: render(token.slice(1, -1)) }} />
    ) : (
      token
    )
    ;(bold ?? out).push(node)
  })

  return <>{out}</>
})
