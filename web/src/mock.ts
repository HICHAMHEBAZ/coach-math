// In-browser stand-in for the whole API (?mock=1 or VITE_MOCK=1). Same routes, same shapes.
import skillsData from './mockSkills.json'
import type {
  Answer, Exercise, Field, Game, GameResult, GameType, GameVerdict, Hint, HintKind, Lesson, Mode,
  Skill, SkillStateName, Verdict,
} from './types'

type Item = {
  skill: string
  level: 1 | 2 | 3
  statement: string
  figure?: Exercise['figure']
  fields: Field[]
  /** Accepted answers per field: strings for typed maths, numbers for choices and orders. */
  expected: Record<string, (string | number)[]>
  /** Wrong answers we recognise. */
  mistakes?: { value: string | number; say: string }[]
  hints: [string, string, string, string]
  solution: string[]
  games?: { find?: { lines: string[]; wrong: number; explain: string }; pairs?: [string, string][] }
}

const expression = (label = ''): Field => ({ id: 'r', label, type: 'expression' })

function square(id: string, a: number, b: number): [string, Item] {
  const result = `${a * a}x^2+${2 * a * b}x+${b * b}`
  const pretty = `${a * a}x^2 + ${2 * a * b}x + ${b * b}`
  return [id, {
    skill: '3AC-C01.2',
    level: 1,
    statement: `Développe et réduis : $(${a}x+${b})^2$`,
    fields: [expression('Réponse')],
    expected: { r: [result, `${a * a}x^2+${b * b}+${2 * a * b}x`, `${b * b}+${2 * a * b}x+${a * a}x^2`] },
    mistakes: [
      { value: `${a * a}x^2+${b * b}`, say: 'Il manque le double produit $2ab$.' },
      { value: `${a}x^2+${2 * a * b}x+${b * b}`, say: `Le carré porte aussi sur $${a}$ : $(${a}x)^2 = ${a * a}x^2$.` },
      { value: `${a * a}x^2+${a * b}x+${b * b}`, say: 'Le terme du milieu est le **double** produit : multiplie-le par 2.' },
    ],
    hints: [
      'Quelle identité remarquable reconnais-tu : le carré d’une somme, d’une différence, ou un produit de conjugués ?',
      'C’est le carré d’une somme : $(a+b)^2 = a^2 + 2ab + b^2$.',
      'Repère $a$ et $b$, puis calcule les trois termes un par un : $a^2$, $2ab$, $b^2$.',
      `$(${a}x+${b})^2 = (${a}x)^2 + 2 \\times ${a}x \\times ${b} + ${b}^2$`,
    ],
    solution: [
      `$(${a}x+${b})^2 = (${a}x)^2 + 2 \\times ${a}x \\times ${b} + ${b}^2$`,
      `$(${a}x+${b})^2 = ${pretty}$`,
    ],
    games: {
      find: {
        lines: [
          `$(${a}x+${b})^2 = (${a}x)^2 + 2 \\times ${a}x \\times ${b} + ${b}^2$`,
          `$= ${a}x^2 + ${2 * a * b}x + ${b * b}$`,
        ],
        wrong: 1,
        explain: `$(${a}x)^2 = ${a * a}x^2$ : le carré porte sur tout le produit.`,
      },
      pairs: [
        [`$(x+${b})^2$`, `$x^2+${2 * b}x+${b * b}$`],
        [`$(x-${b})^2$`, `$x^2-${2 * b}x+${b * b}$`],
        [`$(x-${b})(x+${b})$`, `$x^2-${b * b}$`],
        [`$(${a}x+1)^2$`, `$${a * a}x^2+${2 * a}x+1$`],
      ],
    },
  }]
}

const ITEMS: Record<string, Item> = Object.fromEntries([
  square('c012-1', 2, 3),
  square('c012-2', 3, 5),
  square('c012-3', 5, 2),
  ['c012-fig', {
    skill: '3AC-C01.2', level: 3,
    statement: 'Un carré a pour côté $x+5$ (en cm). On découpe dans un coin un petit carré de côté $2$ cm.',
    figure: {
      points: { A: [0, 0], B: [9, 0], C: [9, 7], D: [7, 7], E: [7, 9], F: [0, 9] },
      segments: [
        { from: 'A', to: 'B', label: '$x+5$' }, { from: 'B', to: 'C' }, { from: 'C', to: 'D', label: '$2$' },
        { from: 'D', to: 'E', label: '$2$' }, { from: 'E', to: 'F' }, { from: 'F', to: 'A', label: '$x+5$' },
      ],
      right_angles: [['A', 'B', 'C'], ['F', 'A', 'B']],
      hidden_labels: ['A', 'B', 'C', 'D', 'E', 'F'],
      alt: 'Un grand carré de côté x+5 dont on a retiré, dans le coin en haut à droite, un carré de côté 2.',
    },
    fields: [
      { id: 'aire', label: 'Aire restante, développée et réduite', type: 'expression', unit: 'cm²' },
      { id: 'valeur', label: 'Cette aire quand $x = 3$', type: 'number', unit: 'cm²' },
    ],
    expected: { aire: ['x^2+10x+21'], valeur: ['60'] },
    mistakes: [
      { value: 'x^2+21', say: 'Il manque le double produit dans $(x+5)^2$.' },
      { value: 'x^2+6x+9', say: 'On enlève une **aire** : soustrais l’aire du petit carré, pas la longueur de son côté.' },
    ],
    hints: [
      'De quoi est faite l’aire restante : quelles deux aires connais-tu ?',
      'Aire restante $=$ aire du grand carré $-$ aire du petit carré.',
      'Écris cette différence avec les côtés, développe le carré de la somme, puis réduis. Remplace ensuite $x$ par $3$.',
      'Aire $= (x+5)^2 - 2^2$',
    ],
    solution: ['Aire $= (x+5)^2 - 2^2$', 'Aire $= x^2 + 10x + 25 - 4 = x^2 + 10x + 21$', 'Pour $x = 3$ : $(3+5)^2 - 4 = 60$ cm².'],
  } satisfies Item],
  ['c031-1', {
    skill: '3AC-C03.1', level: 1,
    statement: 'Écris sous la forme $a\\sqrt{b}$, avec $b$ le plus petit possible : $\\sqrt{50}$',
    fields: [expression()],
    expected: { r: ['5\\sqrt{2}'] },
    mistakes: [{ value: '25\\sqrt{2}', say: 'On sort la racine de $25$ : $\\sqrt{25} = 5$, pas $25$.' }],
    hints: [
      'Quel carré parfait divise $50$ ?',
      'Utilise $\\sqrt{a \\times b} = \\sqrt{a} \\times \\sqrt{b}$.',
      'Décompose $50$ en un carré parfait fois un entier, puis sépare les racines.',
      '$\\sqrt{50} = \\sqrt{25 \\times 2}$',
    ],
    solution: ['$\\sqrt{50} = \\sqrt{25 \\times 2} = \\sqrt{25} \\times \\sqrt{2}$', '$\\sqrt{50} = 5\\sqrt{2}$'],
  } satisfies Item],
  ['c051-1', {
    skill: '3AC-C05.1', level: 2,
    statement: 'Le triangle $ABC$ est rectangle en $A$. On donne $AB = 8$ cm et $AC = 6$ cm. Calcule $BC$.',
    figure: {
      points: { A: [0, 0], B: [8, 0], C: [0, 6] },
      segments: [{ from: 'A', to: 'B', label: '$8$' }, { from: 'A', to: 'C', label: '$6$' }, { from: 'B', to: 'C', label: '$?$', style: 'dashed' }],
      right_angles: [['B', 'A', 'C']],
      alt: 'Triangle ABC rectangle en A, avec AB égal à 8 et AC égal à 6',
    },
    fields: [{ id: 'r', label: '$BC$', type: 'number', unit: 'cm' }],
    expected: { r: ['10'] },
    mistakes: [
      { value: '14', say: 'On additionne les carrés des côtés, pas les côtés.' },
      { value: '100', say: '$100$ est $BC^2$. Il reste à prendre la racine carrée.' },
    ],
    hints: [
      'Quel côté est l’hypoténuse dans ce triangle ?',
      'Le théorème de Pythagore relie les carrés des trois côtés.',
      'Écris $BC^2 = AB^2 + AC^2$, calcule, puis prends la racine carrée.',
      '$BC^2 = 8^2 + 6^2$',
    ],
    solution: ['$BC^2 = AB^2 + AC^2 = 64 + 36 = 100$', '$BC = \\sqrt{100} = 10$ cm'],
  } satisfies Item],
  ['f04-1', {
    skill: '2AC-F04', level: 2,
    statement: 'Résous l’équation $x^2 = 49$.',
    fields: [{ id: 'r', label: 'Les solutions', type: 'set' }],
    expected: { r: ['7;-7', '-7;7'] },
    mistakes: [{ value: '7', say: 'Il y a aussi la solution négative : $(-7)^2 = 49$.' }],
    hints: [
      'Combien de nombres ont pour carré $49$ ?',
      'Un nombre et son opposé ont le même carré.',
      'Pour $x^2 = a$ avec $a > 0$, les solutions sont $\\sqrt{a}$ et $-\\sqrt{a}$.',
      '$x = \\sqrt{49}$ ou $x = -\\sqrt{49}$',
    ],
    solution: ['$x = \\sqrt{49}$ ou $x = -\\sqrt{49}$', 'Les solutions sont $7$ et $-7$.'],
  } satisfies Item],
  ['c013-1', {
    skill: '3AC-C01.3', level: 2,
    statement: 'Remets dans l’ordre la factorisation de $3x^2 + 6x$.',
    fields: [{
      id: 'o', label: '', type: 'order',
      options: ['$= 3x(x + 2)$', '$3x^2 + 6x$', '$= 3x \\times x + 3x \\times 2$'],
    }],
    expected: { o: [1, 2, 0] },
    hints: [
      'Par quoi commence-t-on : la somme ou le produit ?',
      'Factoriser, c’est passer d’une somme à un produit.',
      'Écris chaque terme avec le facteur commun, puis mets-le devant la parenthèse.',
      'La première ligne est $3x^2 + 6x$.',
    ],
    solution: ['$3x^2 + 6x = 3x \\times x + 3x \\times 2$', '$3x^2 + 6x = 3x(x + 2)$'],
  } satisfies Item],
  ['c041-1', {
    skill: '3AC-C04.1', level: 1,
    statement: 'Dans le triangle $ABC$, $M$ est sur $[AB]$, $N$ est sur $[AC]$ et $(MN)$ est parallèle à $(BC)$. Quelle égalité est vraie ?',
    figure: {
      points: { A: [3, 5], B: [0, 0], C: [7, 0], M: [1.5, 2.5], N: [5, 2.5] },
      segments: [{ from: 'A', to: 'B' }, { from: 'A', to: 'C' }, { from: 'B', to: 'C' }, { from: 'M', to: 'N' }],
      alt: 'Triangle ABC avec un segment MN parallèle à BC',
    },
    fields: [{
      id: 'c', label: '', type: 'choice',
      options: ['$\\frac{AM}{MB} = \\frac{MN}{BC}$', '$\\frac{AM}{AB} = \\frac{AN}{AC} = \\frac{MN}{BC}$', '$\\frac{AM}{AB} = \\frac{NC}{AC}$'],
    }],
    expected: { c: [1] },
    mistakes: [{ value: 0, say: 'Dans Thalès, on part du sommet $A$ et on divise par le côté entier.' }],
    hints: [
      'Quel point est commun aux deux triangles de la figure ?',
      'Thalès compare les côtés du petit triangle $AMN$ à ceux du grand $ABC$.',
      'Chaque rapport s’écrit côté du petit triangle sur côté correspondant du grand.',
      'Commence par $\\frac{AM}{AB}$.',
    ],
    solution: ['Le petit triangle est $AMN$, le grand est $ABC$.', '$\\frac{AM}{AB} = \\frac{AN}{AC} = \\frac{MN}{BC}$'],
  } satisfies Item],
])

const LESSONS: Record<string, Omit<Lesson, 'skill' | 'title'>> = {
  '3AC-C01.1': {
    idea: ['Développer, c’est transformer un produit en une somme.', 'Avec deux parenthèses, **chaque terme** de la première multiplie chaque terme de la seconde : $(a+b)(c+d) = ac + ad + bc + bd$.'],
    example: { statement: 'Développe $(x+2)(x+5)$.', steps: ['$x \\times x + x \\times 5 + 2 \\times x + 2 \\times 5$', '$x^2 + 5x + 2x + 10$', '$x^2 + 7x + 10$'] },
    remember: ['$(a+b)(c+d) = ac + ad + bc + bd$', 'On réduit à la fin les termes semblables.'],
  },
  '3AC-C01.2': {
    idea: [
      'Certains produits reviennent si souvent qu’on les apprend par cœur : ce sont les identités remarquables.',
      'Le carré d’une somme $(a+b)^2$ n’est pas $a^2+b^2$ : il y a en plus deux rectangles d’aire $ab$, le **double produit**.',
      'Avant de développer, repère qui joue le rôle de $a$ et qui joue le rôle de $b$.',
    ],
    example: {
      statement: 'Développe $(3x+4)^2$.',
      steps: ['Ici $a = 3x$ et $b = 4$.', '$(3x+4)^2 = (3x)^2 + 2 \\times 3x \\times 4 + 4^2$', '$(3x+4)^2 = 9x^2 + 24x + 16$'],
    },
    remember: ['$(a+b)^2 = a^2 + 2ab + b^2$', '$(a-b)^2 = a^2 - 2ab + b^2$', '$(a+b)(a-b) = a^2 - b^2$'],
  },
  '3AC-C01.3': {
    idea: ['Factoriser, c’est le chemin inverse de développer : on passe d’une somme à un produit.', 'On cherche ce que tous les termes ont en commun.'],
    example: { statement: 'Factorise $5x + 15$.', steps: ['$5x + 15 = 5 \\times x + 5 \\times 3$', '$5(x+3)$'] },
    remember: ['$ka + kb = k(a+b)$'],
  },
  '3AC-C03.1': {
    idea: ['La racine carrée de $a$, avec $a \\geq 0$, est le nombre positif dont le carré vaut $a$.', 'Pour simplifier, on fait sortir les carrés parfaits de la racine.'],
    example: { statement: 'Simplifie $\\sqrt{18}$.', steps: ['$\\sqrt{18} = \\sqrt{9 \\times 2}$', '$\\sqrt{9} \\times \\sqrt{2}$', '$3\\sqrt{2}$'] },
    remember: ['$\\sqrt{a \\times b} = \\sqrt{a} \\times \\sqrt{b}$ pour $a$ et $b$ positifs.', '$\\sqrt{a^2} = a$ pour $a$ positif.'],
  },
  '3AC-C05.1': {
    idea: ['Dans un triangle rectangle, le plus grand côté, en face de l’angle droit, est l’**hypoténuse**.', 'Le théorème de Pythagore relie les longueurs des trois côtés.'],
    example: { statement: '$ABC$ est rectangle en $A$, $AB = 3$ et $AC = 4$. Calcule $BC$.', steps: ['$BC^2 = AB^2 + AC^2$', '$BC^2 = 9 + 16 = 25$', '$BC = 5$'] },
    remember: ['Rectangle en $A$ : $BC^2 = AB^2 + AC^2$.'],
  },
}

const STATES: Record<string, [SkillStateName, number]> = {
  '1AC-F01': ['solid', 4], '1AC-F02': ['solid', 3], '1AC-F03': ['learning', 1], '2AC-F03': ['solid', 3],
  '3AC-C01.1': ['review-due', 3], '3AC-C01.2': ['learning', 1],
}

const skills: Skill[] = skillsData.skills.map((s) => {
  const [state, successes] = STATES[s.id] ?? ['new', 0]
  return { ...s, state, successes, due: state === 'review-due' ? '2027-01-01' : null }
})
const titleOf = (id: string) => skills.find((s) => s.id === id)?.title ?? id

type Progress = { attempts: number; hints: Hint[]; solved: boolean; mode: Mode }
const progress = new Map<string, Progress>()
const turns = new Map<string, number>()
const DIAGNOSTIC = ['c012-1', 'c031-1', 'f04-1']
const diagnostic: { skill: string; title: string; ok: boolean }[] = []
let diagnosticStep = 0
let diagnosticDue = false
let photoExercises = 0

function progressOf(id: string): Progress {
  let p = progress.get(id)
  if (!p) progress.set(id, (p = { attempts: 0, hints: [], solved: false, mode: 'practice' }))
  return p
}

function view(id: string): Exercise {
  const item = ITEMS[id]
  const p = progressOf(id)
  return {
    id, skill: item.skill, skillTitle: titleOf(item.skill), level: item.level, mode: p.mode,
    statement: item.statement, figure: item.figure, fields: item.fields, checkable: item.fields.length > 0,
    attempts: p.attempts, hintsUsed: p.hints.length, solved: p.solved, source: id.startsWith('photo') ? 'photo' : 'pack',
  }
}

function open(id: string, mode: Mode): Exercise {
  progress.set(id, { attempts: 0, hints: [], solved: false, mode })
  sessionStorage.removeItem(`sheet:${id}`)
  return view(id)
}

const normal = (v: string | number) =>
  String(v).replace(/\\left|\\right|\\,|\\;|\s/g, '').replace(/\{,\}/g, ',').replace(/\^\{(\w)\}/g, '^$1')
    .replace(/\\sqrt(\d)/g, '\\sqrt{$1}').replace(/−/g, '-')

function matches(field: Field, expected: (string | number)[], value: Answer): boolean {
  if (field.type === 'order') return JSON.stringify(value) === JSON.stringify(expected)
  return expected.some((e) => normal(e) === normal(value as string | number))
}

function answer(id: string, answers: Record<string, Answer>): Verdict {
  const item = ITEMS[id]
  const p = progressOf(id)
  const state = skills.find((s) => s.id === item.skill)?.state ?? 'learning'
  const unreadable = Object.values(answers).some((v) => typeof v === 'string' && /placeholder|^[+\-*/^=]$/.test(v))
  if (unreadable) {
    return {
      correct: false, counted: false, fields: {}, state, nextHint: false, twin: false,
      message: 'Je n’ai pas réussi à lire ta réponse. Complète les cases vides, puis vérifie à nouveau.',
    }
  }
  const fields: Verdict['fields'] = {}
  let correct = true
  for (const field of item.fields) {
    const value = answers[field.id]
    const ok = matches(field, item.expected[field.id], value)
    const known = item.mistakes?.find((m) => normal(m.value) === normal(value as string | number))
    fields[field.id] = { correct: ok, say: ok ? undefined : known?.say }
    correct &&= ok
  }
  p.attempts += 1
  p.solved ||= correct
  if (p.mode === 'diagnostic') diagnostic.push({ skill: item.skill, title: titleOf(item.skill), ok: correct })
  return {
    correct, fields, state, counted: true, nextHint: !correct, twin: false,
    message: correct ? 'Juste. Ta réponse est correcte.'
      : p.mode === 'diagnostic' ? 'Pas encore. On y reviendra ensemble.'
        : 'Ce n’est pas encore ça. Regarde la correction sur ta ligne, puis réessaie.',
  }
}

const KINDS: HintKind[] = ['question', 'idea', 'method', 'first_line', 'solution']

function nextExercise(skill: string | undefined, mode: Mode) {
  if (mode === 'diagnostic') {
    if (diagnosticStep < DIAGNOSTIC.length) return open(DIAGNOSTIC[diagnosticStep++], mode)
    diagnosticDue = false
    return { done: true, summary: diagnostic }
  }
  const wanted = skill ?? (mode === 'defi' ? '3AC-C05.1' : mode === 'review' ? '3AC-C01.3' : '3AC-C01.2')
  const pool = Object.keys(ITEMS).filter((id) => ITEMS[id].skill === wanted)
  if (!pool.length) return fail(404, 'no_template', 'Il n’y a pas encore d’exercice pour cette compétence. Choisis-en une autre.')
  const turn = turns.get(wanted) ?? 0
  turns.set(wanted, turn + 1)
  return open(pool[turn % pool.length], mode)
}

function gameTypes(id: string): GameType[] {
  const item = ITEMS[id]
  const types: GameType[] = []
  if (item.games?.find) types.push('find_mistake')
  if (item.solution.length >= 2) types.push('order_steps')
  if (item.games?.pairs) types.push('match_pairs')
  if (item.skill === '3AC-C01.2') types.push('boss')
  return types
}

// Fixed shuffles, so a reload shows the same game.
const reversed = <T,>(list: T[]) => [...list].reverse()
const mixed = <T,>(list: T[]) => [list[2], list[0], list[3], list[1]]

function game(id: string, type: GameType): Game | Response {
  const item = ITEMS[id]
  if (!gameTypes(id).includes(type)) return fail(404, 'no_game', 'Ce jeu n’existe pas pour cet exercice.')
  if (type === 'find_mistake') return { type, lines: item.games!.find!.lines, prompt: 'Une ligne est fausse. Laquelle ?' }
  if (type === 'order_steps') return { type, lines: reversed(item.solution), prompt: 'Remets les lignes de la solution dans l’ordre.' }
  if (type === 'match_pairs') {
    const pairs = item.games!.pairs!
    return { type, left: pairs.map((p) => p[0]), right: mixed(pairs.map((p) => p[1])), prompt: 'Associe chaque produit à son développement.' }
  }
  return { type, exercises: ['c012-1', 'c012-2', 'c012-fig'].map((x) => open(x, 'practice')) }
}

function play(id: string, result: GameResult): GameVerdict {
  const item = ITEMS[id]
  let correct = false
  let explain = ''
  if ('line' in result) {
    correct = result.line === item.games!.find!.wrong
    explain = item.games!.find!.explain
  } else if ('order' in result) {
    const shown = reversed(item.solution)
    correct = result.order.every((i, n) => shown[i] === item.solution[n])
    explain = correct ? '' : `La solution commence par : ${item.solution[0]}`
  } else {
    const pairs = item.games!.pairs!
    const right = mixed(pairs.map((p) => p[1]))
    correct = result.pairs.length === pairs.length && result.pairs.every(([l, r]) => pairs[l][1] === right[r])
    explain = correct ? '' : 'Développe chaque produit de gauche pour retrouver sa partenaire.'
  }
  return { correct, explain, message: correct ? 'Juste.' : 'Pas encore.' }
}

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
const fail = (status: number, code: string, message: string) => reply({ error: { code, message } }, status)
const attemptFirst = () => fail(409, 'attempt_first', 'Essaie d’abord de répondre. Ensuite je t’aide.')

export function resetMock(options: { diagnostic?: boolean } = {}) {
  progress.clear()
  turns.clear()
  diagnostic.length = 0
  diagnosticStep = 0
  diagnosticDue = options.diagnostic ?? false
}

function state() {
  const proposal = (skill: string, reason: string) => ({ skill, title: titleOf(skill), mode: 'practice', reason })
  return {
    chapters: skillsData.chapters,
    skills,
    today: {
      kind: diagnosticDue ? 'diagnostic' : 'normal',
      reviews: 1,
      proposals: [
        proposal('3AC-C01.2', 'Tu l’as commencé. Encore deux réussites seul pour l’acquérir.'),
        proposal('3AC-C05.1', 'Nouveau chapitre, tu as les bases pour le commencer.'),
        proposal('3AC-C03.1', 'Les racines carrées servent partout ensuite.'),
      ],
    },
    ai: { tutor: false, vision: true, speech: false, generate: false, tts: false },
    week: { attempts: 23, corrected: 6, reviews: 3, days: 3 },
    storage: 'ok',
  }
}

const PARENT = {
  learned: [{ skill: '1AC-F01', title: 'Priorités et parenthèses' }, { skill: '2AC-F03', title: 'Calcul littéral' }],
  weak: [{
    skill: '3AC-C01.2', title: 'Développer avec les identités remarquables',
    mistakes: [{ tag: 'double-produit', say: 'Oubli du double produit $2ab$.', count: 3 }],
    cause: { skill: '3AC-C01.1', title: 'Développer un produit de deux parenthèses' },
  }],
  week: { attempts: 23, corrected: 6, reviews: 3, days: 3 },
  log: [
    { time: '2027-01-01T18:42:00', kind: 'answer', text: 'Réponse juste sur les identités remarquables.' },
    { time: '2027-01-01T18:37:00', kind: 'hint', text: 'Indice demandé : la méthode.' },
  ],
  flagged: [],
  cost: { month: 0.42, cap: 5 },
  tone: 'sarcastic',
}

function route(method: string, path: string, body: Record<string, unknown>): unknown {
  if (path === '/state') return state()
  if (path === '/parent') return PARENT
  if (path === '/parent/tone') return Object.assign(PARENT, { tone: body.tone })
  if (path === '/photo') {
    return {
      token: 'mock', statement: 'Développe et réduis : $(2x+3)^2$', expression: '(2x+3)^2', task: 'expand',
      skill: '3AC-C01.2', doubts: ['L’exposant : est-ce bien un carré ?'],
    }
  }
  if (path === '/photo/confirm') {
    const id = `photo-${++photoExercises}`
    const known = body.task === 'expand' && normal(String(body.expression)) === '(2x+3)^2'
    ITEMS[id] = known ? { ...ITEMS['c012-1'], statement: String(body.statement) } : {
      skill: String(body.skill), level: 1, statement: String(body.statement), fields: [], expected: {},
      hints: [
        'Que te demande-t-on exactement ?', 'Repère dans la leçon la règle qui s’applique.',
        'Écris la règle, puis remplace par tes nombres.', 'Commence par recopier l’expression.',
      ],
      solution: ['Relis la leçon de ce chapitre.', 'Applique la règle ligne par ligne.'],
    }
    return open(id, 'photo')
  }
  if (path === '/darija') {
    return { phrases: [{ id: 'd01', say: 'ما فهمتش هاد السؤال', latin: 'ma fhemtch had sou2al', fr: 'Je ne comprends pas cette question' }] }
  }
  if (path === '/templates/generate') return fail(503, 'ai_off', 'La création d’exercices n’est pas activée.')
  if (path === '/exercise' && method === 'POST') return nextExercise(body.skill as string | undefined, body.mode as Mode)

  const lesson = /^\/lesson\/(.+)$/.exec(path)
  if (lesson) {
    const id = decodeURIComponent(lesson[1])
    return LESSONS[id] ? { skill: id, title: titleOf(id), ...LESSONS[id] }
      : fail(404, 'no_lesson', 'La leçon de cette compétence n’est pas encore écrite.')
  }

  const [, rawId, action, type] = /^\/exercise\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(path) ?? []
  const id = decodeURIComponent(rawId ?? '')
  const item = ITEMS[id]
  if (!item) return fail(404, 'not_found', 'Cet exercice n’existe plus. Reviens à Aujourd’hui.')
  const p = progressOf(id)
  if (!action) return view(id)
  if (action === 'answer') return answer(id, body.answers as Record<string, Answer>)
  if (action === 'hints') return { hints: p.hints }
  if (action === 'hint') {
    if (p.attempts === 0 && item.fields.length) return attemptFirst()
    const step = Math.min(p.hints.length + 1, 5)
    const hint: Hint = step === 5
      ? { step, kind: 'solution', text: 'Voici la solution complète.', lines: item.solution, last: true }
      : { step, kind: KINDS[step - 1], text: item.hints[step - 1], last: false }
    if (p.hints.length < 5) p.hints.push(hint)
    return hint
  }
  if (action === 'ask') {
    if (p.attempts === 0 && item.fields.length) return attemptFirst()
    return { by: 'pack', reply: item.hints[Math.min(p.hints.length, 2)] }
  }
  if (action === 'games') return gameTypes(id)
  if (action === 'game') return method === 'GET' ? game(id, type as GameType) : play(id, body.result as GameResult)
  return fail(404, 'not_found', 'Cette adresse n’existe pas.')
}

export async function mockFetch(path: string, init: RequestInit): Promise<Response> {
  const body = typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {}
  const result = route(init.method ?? 'GET', path.replace(/^\/api/, ''), body)
  return result instanceof Response ? result : reply(result)
}
