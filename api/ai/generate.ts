// Ask for new exercise templates; keep only those the maths engine validates.
// The request holds the skill and the rules only, nothing about the child.
import { randomUUID } from 'node:crypto'
import { validateTemplate } from '../packs.ts'
import { AIError, type AIClient } from './client.ts'

const PROMPT = `Tu écris des modèles d'exercices de maths pour le collège (programme marocain, en français, tutoiement).
Réponds en JSON : {"templates": [modèle, ...]} avec 3 modèles. Chaque modèle :
{"id": "x", "level": 1|2|3, "params": {"a": {"range": [2, 9]}}, "constraints": ["..."], "derived": {},
 "statement": "texte, maths entre $...$, valeurs insérées par <<expression>>",
 "fields": [{"id": "r", "label": "Réponse", "type": "expression|number|choice|set", "answer": "expression",
   "form": "expanded|factored|irreducible|simplified_root|rational_denominator|scientific|power (facultatif)",
   "mistakes": [{"when": "valeur fausse", "tag": "nom-court", "say": "explication"}]}],
 "hints": {"question": "...", "idea": "...", "method": "...", "first_line": "..."},
 "solution": ["ligne 1", "ligne finale avec la réponse"]}
Les expressions sont en syntaxe Python (** pour les puissances ; sqrt, expand, factor, gcd, abs).
Aucun indice ne donne la réponse finale. Pas de figure. level : 1 direct, 2 familier, 3 situation nouvelle.`

export type Accepted = Record<string, unknown> & { id: string }

/** The accepted raw templates with new ids, and the reasons for the rejected ones */
export async function generate(client: AIClient, skill: string, title: string, level: number, example?: object): Promise<[Accepted[], string[]]> {
  const ask = `Compétence : ${skill} - ${title}. Niveau demandé : ${level}.` + (example ? '\nExemple de modèle valide :\n' + JSON.stringify(example) : '')
  const { templates } = await client.chatJson('generate', [{ role: 'system', content: PROMPT }, { role: 'user', content: ask }])
  if (!Array.isArray(templates)) throw new AIError('réponse illisible')
  const accepted: Accepted[] = []
  const reasons: string[] = []
  for (const raw of templates.slice(0, 5) as unknown[]) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      reasons.push('modèle illisible')
      continue
    }
    const item: Accepted = { ...raw, id: `${skill}-tai${randomUUID().slice(0, 8)}` }
    const problem = item.figure ? 'figure : à faire approuver par un adulte' : validateTemplate(item)[0]
    if (problem) reasons.push(problem.slice(0, 200))
    else accepted.push(item)
  }
  return [accepted, reasons]
}
