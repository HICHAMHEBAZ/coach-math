# Shared contract (all parts build against this)

Layout: `api/` server in TypeScript (Node, no framework), `api/tests/`, `content/skills.json`, `content/packs/<skill-id>.yaml`,
`web/` React + TypeScript (Vite), `supabase/schema.sql`, `data/` local files (never committed).
Node runs the `.ts` files directly; `npm run bundle` makes `dist/`. UI and content in French (tutoiement).
Inline maths in any text: `$latex$`. Decimal comma in French display: `2{,}5`.

## 1. Lesson pack (YAML, one per skill)

```yaml
skill: 3AC-C01.2
lesson:
  idea: ["paragraph", ...]            # 2-4 short paragraphs
  example: {statement: "...", steps: ["...", ...]}
  remember: ["rule", ...]             # 1-4
templates:
  - id: 3AC-C01.2-t1
    level: 1                          # 1 direct, 2 familiar, 3 unfamiliar (official exam levels)
    params: {a: {range: [2, 6]}, b: {choices: [1, 3, 5]}}   # integers, or lists of strings for choices
    constraints: ["gcd(a, b) == 1"]
    derived: {n: "a*b"}               # evaluated in order, may use earlier ones
    statement: "Développe et réduis : $(<<a>>x+<<b>>)^2$"
    figure: {...}                     # optional, see 3
    fields:
      - id: r
        label: "Réponse"              # may be ""
        type: expression              # expression | number | choice | order | set
        answer: "expand((a*x+b)**2)"  # DSL expression; for choice: index expr or int; order: omitted
        form: expanded                # optional, see 2
        unit: "cm"                    # optional, display only
        options: ["...", "..."]       # choice: shown shuffled; order: lines listed in the CORRECT order
        mistakes:                     # wrong values we recognise; not for order
          - {when: "a**2*x**2+b**2", tag: double-produit, say: "Il manque le double produit $2ab$."}
    hints: {question: "...", idea: "...", method: "...", first_line: "..."}   # none gives the final answer
    solution: ["line 1", "line 2", ...]   # 2+ lines, each may hold $...$; last line has the answer
```
For choice mistakes, `when` is the index (int) of the wrong option in the authored list.

### DSL
`<<expr>>` in any string is evaluated and printed as LaTeX. Raw LaTeX around it stays verbatim, so
unsimplified forms are written by hand: `\sqrt{<<n>>}`, `\frac{<<a>>}{<<b>>}`.
Expressions use Python's operators, read by a whitelist parser (`api/maths/dsl.ts`, never `eval`).
Names: params, derived, and symbols x y z a..z when not params. Operators + - * / ** == != < > <= >= and or not.
`/` of integers is exact (Rational). Functions: sqrt expand factor simplify abs gcd lcm min max Rational
cos_deg sin_deg tan_deg round_to(v,n) is_square(n) int_sqrt(n) pi.
Print helpers (return LaTeX text): `signed(v)` "+3"/"-3"; `paren(v)` wraps negatives; `dec(v)` decimal with
comma; `term(c, "x")` coefficient form: "", "x", "-x", "3x"; `sterm(c,"x")` the same with a leading + sign;
`rel(a, b)` the sign to write between two numbers: `<`, `>` or `=`.

## 2. Maths check (`api/maths/`)
`latex.ts` reads what MathLive emits; `check.ts` compares it with the answer: `{correct, reason, mistake}`.
Parser: integers, decimals with , or . or {,}; letters; + - − \times \cdot * : / \div; \frac \dfrac and the
shorthand \frac12; ^ with or without braces; \sqrt, \sqrt[3]; ( ) \left \right [ ]; implicit products
(2x, 3\sqrt2, (x+1)(x-2)); \pi; spaces \, \; ignored. Limit: 200 chars, exponents at most 50 in size, else ParseError.
Forms: expanded, factored (a product or power of non-constant factors, whole expression), irreducible
(fraction in lowest terms), simplified_root (a\sqrt b, b square-free), rational_denominator, scientific (a\times10^n,
1<=|a|<10), power (single power). Right value but wrong form: correct False, reason "forme".
Form is checked on the unevaluated input. number: exact equality, or `tolerance:` when the field has one.
set: answer list, input "3;-3" or "3 et -3", order free. order: answer is a list of line indices.
Unreadable input: reason "illisible" and it is NOT counted as an attempt.

`api/packs.ts` loads the packs, draws an exercise (retries constraints, max 200) and validates a template: unknown
skill/field, answers that fail their own check, a mistake equal to the answer, hint containing the final answer,
unresolved `<<`, KaTeX-breaking braces. `node api/validate.ts [file...]` prints problems, exit 1 if any.

## 3. Figure (rendered by one web component; numbers may be DSL strings, resolved by draw)
```yaml
figure:
  points: {A: [0, 0], B: [4, 0], C: [0, 3]}       # y up, any scale; renderer fits and keeps ratio
  segments: [{from: A, to: B, label: "$4$", style: solid}]   # label optional; style solid|dashed
  right_angles: [[B, A, C]]                       # vertex in the middle
  angles: [{at: [B, A, C], label: "$35°$"}]
  circles: [{center: O, through: A}]
  hidden_labels: [D]                              # points drawn without a name
  alt: "Triangle ABC rectangle en A"              # required
```

## 4. HTTP API (JSON, prefix /api, errors `{"error": {"code","message"}}`, message in French)
Exercise as sent to the client (NEVER with answers, mistakes, hints or solution):
```ts
type Field = {id: string; label: string; type: 'expression'|'number'|'choice'|'order'|'set'; unit?: string; options?: string[]}
type Exercise = {id: string; skill: string; skillTitle: string; level: 1|2|3; mode: Mode; statement: string;
  figure?: Figure; fields: Field[]; checkable: boolean; attempts: number; hintsUsed: number; solved: boolean; source: 'pack'|'photo'|'ai'}
type Mode = 'practice'|'review'|'defi'|'diagnostic'|'twin'|'photo'
type SkillState = 'new'|'learning'|'solid'|'review-due'
```
Choice/order options are shuffled by the server; the client sends back indices in the SHOWN order.

| Route | Body | Returns |
|---|---|---|
| GET /state | | `{chapters:[{id,title}], skills:[{id,title,chapter,prerequisites,state,due,successes}], today:{kind:'diagnostic'|'normal', reviews:number, proposals:[{skill,title,mode,reason}]}, ai:{tutor,vision,speech,tts,generate: boolean}, week:{attempts,corrected,reviews,days}, storage:'ok'|'late'|'temporary'}` proposals: 1 to 3, reason in French |
| GET /lesson/{skill} | | `{skill,title,idea,example,remember}` |
| POST /exercise | `{skill?, mode}` | Exercise. defi: mixes known skills, level 3 first. diagnostic: next test item, or `{done:true, summary:[{skill,title,ok}]}` |
| GET /exercise/{id} | | Exercise |
| POST /exercise/{id}/answer | `{answers:{fieldId: string or number or number[]}}` | `{correct, fields:{id:{correct,reason?,say?}}, message, state, nextHint:boolean, twin:boolean, counted:boolean}` |
| POST /exercise/{id}/hint | | `{step:1..5, kind:'question'|'idea'|'method'|'first_line'|'solution', text, lines?: string[], last:boolean}`; 409 `attempt_first` before a first attempt. After solution, the next exercise is a twin |
| GET /exercise/{id}/hints | | `{hints:[...]}` already given |
| POST /exercise/{id}/ask | `{text}` | `{reply, by:'ai'|'pack'}`; 409 attempt_first as above |
| GET /exercise/{id}/game/{type} | | see 5 |
| POST /exercise/{id}/game/{type} | `{result}` | `{correct, message, explain}` |
| POST /photo | multipart `image` | `{token, statement, expression?: string, task?: string, skill?: string, doubts: string[]}`; 503 `ai_off` |
| POST /photo/confirm | `{token?, statement, expression?, task, skill}` | Exercise (mode photo). Works without AI: he can type an exercise |
| POST /exercise/{id}/talk | multipart `audio` | a spoken question, answered in pieces: one JSON object per line, `{type:'heard',text}`, `{type:'say',text}` per sentence, `{type:'sound',wav:base64}` in the same order, `{type:'done',reply,by}` or `{type:'error',code,message}` |
| GET /waiting-sounds | | `{sounds:[base64 WAV]}` said at once while the answer is being made |
| POST /say | `{text}` the coach's words only | audio bytes (WAV); 503 ai_off |
| GET /darija | | `{phrases:[{id,say,latin,fr}]}` test sentences from `content/darija/phrases.yaml` |
| POST /darija/{id} | multipart `audio` | one result per listening model: `{model, heard, wrong: 0..1, ok, missing:[]}`; nothing stored |
| POST /templates/generate | `{skill}` | `{accepted:number, rejected:number, reasons:string[]}`; 503 ai_off |
| GET /parent | header `X-Pin` when PARENT_PIN is set | `{learned:[], weak:[{skill,title,mistakes:[{tag,say,count}],cause?:{skill,title}}], week, log:[{time,kind,text}], flagged:[], cost:{month:number, cap:number}, tone:'sarcastic'|'gentle'}` |
| POST /parent/tone | `{tone}`, header `X-Pin` as above | `{tone}` |

Access: off this computer every route needs the header `X-Access` (ACCESS_CODE, URI-encoded): 401 `access`, 503 `no_code`
when none is set. Data not reachable: 503 `storage`.

Photo tasks: expand, factor, simplify, solve, compute, other. For the first five plus an expression, the engine
builds the field and answer, `checkable:true`. `other`: `checkable:false`, the app says it cannot check it.

## 5. Games (built by code from a template's solution and mistakes; no AI needed)
- find_mistake: `{type, lines:[string], prompt}` one line altered with a recognised mistake; result `{line:number}`
- order_steps: `{type, lines:[string], prompt}` shuffled; result `{order:number[]}`
- match_pairs: `{type, left:[string], right:[string], prompt}` 4 pairs drawn from the skill; result `{pairs:[[l,r]]}`
- boss: `{type, exercises:[Exercise]}` three exercises, rising level, each answered by the normal route
404 `no_game` when a type cannot be built for that exercise; `GET /exercise/{id}/games` lists those available.

## 6. Tracker rules
Unaided success = correct on the first counted attempt with no hint. solid = 3 unaided successes on at least
2 different days. review-due after 1, 3, 7, 21 days, then every 21. Failed review returns to learning.
Two failures on a skill: propose its weakest unproven prerequisite, with the reason.

## 7. AI jobs (`api/ai/`), off until OPENROUTER_API_KEY is set
One key turns on all jobs: GENERATE_, TUTOR_, VISION_, SPEECH_ (listening), TTS_ (voice). Default models are in
`api/settings.ts`, every variable is explained in `.env.example`. `<JOB>_MODEL=off` stops a job. A job with its own
BASE_URL and API_KEY uses another provider; the OpenRouter key is never sent there. OpenRouter calls only go to hosts
that keep no copy: the quickest for the live jobs (tutor, speech, tts), the cheapest for the others.
Rules: keys never leave the server or the logs; no name, age, school or history is ever sent; timeout 60 s, one retry;
over the cap = ai_off. Generated exercises are accepted only if the validator finds nothing.
Tutor: the server picks the ladder step; the prompt has statement, his attempt, step and tone. Each sentence is checked
before it is shown or spoken: below step 5, one that contains the final answer is replaced by the pack hint. Tone is
sarcastic about the mistake, never about him; it turns gentle after 3 failed tries or when he runs himself down.
Photos and audio are never written to disk.

## 8. Saved data (`api/store.ts`)
Kept in memory and written before each answer leaves: to Supabase when DB_SECRET is set, else to `data/coach.json`.
