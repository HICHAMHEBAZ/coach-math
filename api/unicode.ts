/** A pattern whose \b and \w know accents and Arabic letters (JavaScript's own only know a-z). */
export function words(source: string, flags = ''): RegExp {
  const w = '\\p{L}\\p{N}_'
  return new RegExp(
    source.replaceAll('\\b', `(?:(?<![${w}])(?=[${w}])|(?<=[${w}])(?![${w}]))`).replaceAll('\\w', `[${w}]`), flags + 'u')
}

/** Lower case, no accents, no Arabic vowel marks, one shape per Arabic letter */
export const plain = (text: string) =>
  text.toLowerCase().replaceAll('\u0640', '').normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/[ىةگڭ]/g, (c) => ({ ى: 'ي', ة: 'ه' })[c] ?? 'ك').replace(/[’'\-\s]+/g, ' ')
