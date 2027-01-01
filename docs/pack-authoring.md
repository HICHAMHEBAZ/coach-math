# Writing a lesson pack

Copy `content/packs/3AC-C01.2.yaml` (levels 1, 2, 3; a figure; two fields). Format: `contract.md` §1, §3.
Validate from `app/` (add file paths to check only those):

```
node api/validate.ts content/packs/X.yaml
```

## Traps
**YAML**
- Put text with LaTeX in single quotes: backslashes stay as written, an apostrophe is doubled (`l''aire`).
  In double quotes write `\\times`, otherwise `\t` becomes a tab.
- Quote every DSL expression. Quote `'y'`, `'n'`, `'oui'`, `'non'` used as choices.

**Printing `<<...>>`**
- `<<a>>x` prints "1x" when a = 1: exclude 1 in `params`, or use `<<term(a, "x")>>` (`sterm` adds the + sign).
- `+<<b>>` prints "+-3" when b < 0: use `<<signed(b)>>`; inside products or powers use `<<paren(b)>>`.
- `2*(x+3)` is distributed as soon as it is evaluated. Write factored text by hand: `$<<k>>(x+<<b>>)$`.
- `dec(v)` is for maths mode (`2{,}5`). No `<<` inside a `<<...>>`.

**Forms** (`form:`) expanded, factored, irreducible, simplified_root, rational_denominator, scientific, power.
- Without a form, typing back the question's own calculation is accepted: set a form.
- `irreducible` refuses decimals (`0,5`) and sums (`2+2`). It suits integer and fraction answers.
- `factored` accepts any product containing `x`, even partially factored (`2(2x+6)`).
- `power` needs one number or letter raised to an integer: `2^7`, not `128`.
- `number` with `tolerance: 0.01` accepts rounded values (say so in the statement).

**Fields**
- `choice`: `answer` and mistake `when` are indices (from 0) in the authored `options`.
- `order`: list lines in the correct order, with no `answer` or `mistakes`.
- `set`: `answer` is a YAML list, e.g. `['a', '-a']`; a mistake `when` is a list too.
- Each mistake must differ from the answer for **every** draw: exclude bad values with `constraints`
  (the sample's `b != c`, `b != v`).

**Hints and solution**
- All four hints are required. None may contain the final answer; `first_line` stops before the result.
- `solution` has 2+ lines; the last one states the answer.
- Games alter or shuffle solution lines: one step per line.

**Limits** exponents ≤ 50, expansions ≤ 500 terms, expressions ≤ 300 characters, 200 tries to satisfy
`constraints`. Allowed functions are listed in `contract.md` §1: anything else is refused.
