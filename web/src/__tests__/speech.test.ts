import { expect, test } from 'vitest'
import { latexToSpeech, textToSpeech } from '../lib/speech'

test.each([
  ['x^2', 'x au carré'],
  ['x^{3}', 'x au cube'],
  ['10^{-3}', '10 puissance moins 3'],
  ['\\frac{1}{2}', '1 sur 2'],
  ['\\frac12', '1 sur 2'],
  ['5\\sqrt{2}', '5 racine carrée de 2'],
  ['\\sqrt[3]{8}', 'racine cubique de 8'],
  ['2{,}5 \\times 4', '2 virgule 5 fois 4'],
  ['(a+b)', 'ouvre la parenthèse a plus b ferme la parenthèse'],
  ['AB = 8', 'A B égale 8'],
  ['35^\\circ', '35 degrés'],
  ['a \\geq 0', 'a supérieur ou égal à 0'],
])('%s', (latex, spoken) => {
  expect(latexToSpeech(latex)).toBe(spoken)
})

test('keeps the French text around the maths and drops bold marks', () => {
  expect(textToSpeech('Le **double** produit : $(2x+3)^2$.')).toBe(
    'Le double produit : ouvre la parenthèse 2 x plus 3 ferme la parenthèse au carré.',
  )
})
