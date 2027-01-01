// Turns the app's "text with $latex$" into words a French voice can read.

const SIMPLE: Record<string, string> = {
  times: 'fois', cdot: 'fois', div: 'divisé par', pm: 'plus ou moins', pi: 'pi',
  le: 'inférieur ou égal à', leq: 'inférieur ou égal à', leqslant: 'inférieur ou égal à',
  ge: 'supérieur ou égal à', geq: 'supérieur ou égal à', geqslant: 'supérieur ou égal à',
  ne: 'différent de', neq: 'différent de', approx: 'environ égal à', in: 'appartient à',
  parallel: 'est parallèle à', perp: 'est perpendiculaire à', Rightarrow: 'donc', circ: 'degrés',
  cos: 'cosinus de', sin: 'sinus de', tan: 'tangente de', alpha: 'alpha', beta: 'bêta', '%': 'pour cent',
  '{': 'accolade', '}': 'accolade',
}
const SYMBOLS: Record<string, string> = {
  '+': 'plus', '-': 'moins', '−': 'moins', '=': 'égale', '<': 'inférieur à', '>': 'supérieur à',
  '*': 'fois', '×': 'fois', '/': 'sur', ':': 'divisé par', '(': 'ouvre la parenthèse', ')': 'ferme la parenthèse',
  '°': 'degrés', ';': ';', ',': ',', '.': '.',
}
const SILENT = new Set(['left', 'right', 'displaystyle', 'quad', 'qquad', 'text', 'mathrm', 'operatorname', ',', ';', '!', ' '])
const WRAPPERS = new Set(['widehat', 'hat', 'overline', 'vec', 'mathbb'])

export function latexToSpeech(latex: string): string {
  const src = latex.replace(/\*\*/g, '').replace(/\{,\}/g, ',').replace(/\^\s*\{?\s*\\circ\s*\}?/g, '°')
  let i = 0

  function group(): string {
    while (src[i] === ' ') i++
    if (src[i] === '{') {
      i++
      const inner = sequence('}')
      i++
      return inner
    }
    // Without braces TeX takes one character: \frac12 is a half.
    return /\d/.test(src[i] ?? '') ? src[i++] : atom()
  }

  function atom(): string {
    const c = src[i]
    if (c === undefined) return ''
    if (/\d/.test(c)) {
      const m = /^\d+(?:,\d+)?/.exec(src.slice(i))![0]
      i += m.length
      return m.replace(',', ' virgule ')
    }
    i++
    if (c === '{') {
      const inner = sequence('}')
      i++
      return inner
    }
    if (c === '\\') {
      const name = /^([a-zA-Z]+|.)/.exec(src.slice(i))?.[0] ?? ''
      i += name.length
      if (/^[dt]?frac$/.test(name)) {
        const top = group()
        return `${top} sur ${group()}`
      }
      if (name === 'sqrt') {
        let index = ''
        if (src[i] === '[') {
          const end = src.indexOf(']', i)
          index = src.slice(i + 1, end)
          i = end + 1
        }
        const kind = index === '3' ? 'racine cubique de' : 'racine carrée de'
        return `${kind} ${group()}`
      }
      if (WRAPPERS.has(name)) {
        const inner = group()
        return name === 'widehat' || name === 'hat' ? `angle ${inner}` : inner
      }
      if (name === 'text' || name === 'mathrm' || name === 'operatorname') {
        if (src[i] === '{') {
          const end = src.indexOf('}', i)
          const raw = src.slice(i + 1, end)
          i = end + 1
          return raw
        }
        return ''
      }
      return SILENT.has(name) ? '' : (SIMPLE[name] ?? '')
    }
    if (/[A-Z]/.test(c)) return c
    return SYMBOLS[c] ?? (c === ' ' || c === '~' ? '' : c)
  }

  function sequence(until?: string): string {
    const out: string[] = []
    while (i < src.length && src[i] !== until) {
      if (src[i] === '^') {
        i++
        const power = group()
        out.push(power === '2' ? 'au carré' : power === '3' ? 'au cube' : `puissance ${power}`)
      } else if (src[i] === '_') {
        i++
        out.push(`indice ${group()}`)
      } else if (src[i] === '[' || src[i] === ']') {
        out.push('crochet')
        i++
      } else {
        out.push(atom())
      }
    }
    return out.filter(Boolean).join(' ')
  }

  return sequence().replace(/\s+/g, ' ').replace(/ ([,.])/g, '$1').trim()
}

export function textToSpeech(text: string): string {
  return text
    .split(/\$([^$]*)\$/)
    .map((part, index) => (index % 2 ? ` ${latexToSpeech(part)} ` : part.replace(/\*\*/g, '')))
    .join('')
    .replace(/\s+/g, ' ')
    .replace(/ ([,.])/g, '$1')
    .trim()
}
