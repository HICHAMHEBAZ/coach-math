// Short plain-text form of a figure label: SVG text cannot host KaTeX.
export function latexToPlain(value: string): string {
  return value
    .replace(/\$/g, '')
    .replace(/\{,\}/g, ',')
    .replace(/\^\s*\{?\\circ\}?/g, '°')
    .replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2')
    .replace(/\\sqrt\{([^{}]*)\}/g, '√$1')
    .replace(/\\widehat\{([^{}]*)\}/g, '$1')
    .replace(/\\(times|cdot)/g, '×')
    .replace(/\\pi/g, 'π')
    .replace(/\\text\{([^{}]*)\}/g, '$1')
    .replace(/\\[,;! ]/g, ' ')
    .replace(/\^\{?2\}?/g, '²')
    .replace(/[{}\\]/g, '')
}
