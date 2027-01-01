# Design: "Au tableau"

Sources: ui-ux-pro-max (accessibility, touch, forms, Lexend) and impeccable's published guidance for working
screens (one family, fixed scale, standard controls, one signature move). Where they conflict, this file decides.
Not used from the generator: claymorphism, Comic Neue, indigo. Too childish for a 3AC pupil.

## Who and where
A 14-15 year old at a desk, phone or tablet beside the exercise book, evening, tired after school.
One task per screen. He should never feel treated as a small child. Light theme only.

## World
A Moroccan classroom: green board, chalk, squared paper, blue ink, red correction. It lends colour, density and
one signature move. Navigation and controls stay standard. No chalk textures, no handwriting fonts, no wood.

**Signature move:** the squared-paper sheet. His answers land on it in blue ink as lines. A wrong line stays and is
marked in red at the exact place with a short note, as a teacher would. Nothing else in the app uses the grid.

## Tokens (CSS variables in tokens.css; no raw hex in components)
| Token | Value | Use |
|---|---|---|
| --board | #16483A | navigation rail, top bar |
| --board-deep | #0F3329 | active nav item, pressed |
| --on-board | #F2F7F4 ; muted #B9D3C8 | text on board |
| --ground | #EFF4F1 | page |
| --sheet | #FFFFFF | work surface |
| --grid | #D5E4EE | squared paper lines, 20px |
| --line | #C6D5CD | borders, dividers |
| --text | #13241D ; --text-2 #47594F | body, secondary |
| --action | #16614A ; hover #0F4D3A ; on #FFFFFF | primary button, links |
| --chalk | #FFD24A ; on #2B2100 | the one "next" thing on a screen, never text on white |
| --ink | #1B3FA8 | his own answers |
| --wrong | #B3261E ; tint #FCEDEB | correction |
| --right | #1C6B3C ; tint #E6F4EA | correct |
| --focus | #1B3FA8, 3px, offset 2px | focus ring (on board: --chalk) |

States for skills never rely on colour alone: new = empty circle, learning = half, solid = check, review-due = clock.

## Type
Lexend Variable, self-hosted. rem: 0.875, 1, 1.125, 1.375, 1.75. Body 1rem/1.55, statement 1.125rem, weights 400/500/650.
KaTeX for maths, never below 1.1em. Tabular numerals. Prose max 65ch. text-wrap: balance on headings.

## Space, shape, motion
4px base: 4 8 12 16 24 32 48. Radius 10px controls, 14px sheets. Flat: borders, not shadows; only popovers have a shadow.
Targets at least 48px, 8px apart. 150-200ms ease-out for state changes. One authored moment: the red mark or green
check drawing itself on the sheet (300ms). prefers-reduced-motion: no movement.

## Layout
- Under 900px: top bar with title and back, bottom nav with 4 items (Aujourd'hui, Programme, Photo, Parent).
- From 900px: left rail 220px in --board; content max 760px; the exercise screen has the sheet left, help panel right.
- The answer input and "Vérifier" stay reachable above the on-screen maths keyboard. No horizontal page scroll at 360px;
  long formulas scroll inside their own box.

## Screens
1. **Aujourd'hui**: one recommended task (chalk button), up to 2 alternatives as plain rows with the reason, the défi,
   reviews due. First visit: explain the short test and start it.
2. **Programme**: chapters as sections, skills as rows with state icon and next action. Semester 1 then "Bases".
3. **Leçon**: idea, worked example revealed step by step, à retenir, "M'exercer".
4. **Exercice**: statement, figure, sheet with past attempts, answer field(s), Vérifier. Help panel: the ladder, one
   step at a time, "Lire à voix haute", question box, push-to-talk when available. After success: next, twin, jouer.
5. **Photo**: take or choose a picture, crop, "Voici ce que j'ai lu" editable with a live maths preview, doubts shown;
   then M'aider / Jouer / D'autres comme ça. With vision off: say so and offer typing the exercise.
6. **Jeux**: find the mistake, order the steps (buttons up/down as well as drag), match pairs, boss.
7. **Parent**: learned, weak with likely cause, log, AI cost, which AI jobs are on.

## Words
French, tu, short. Buttons name the action ("Vérifier", "Voir un indice"). Wrong: say what is right, then where it breaks;
never "Raté !" or "Dommage". Errors: what happened and what to do. No emoji, no exclamation pile-ups.
A permanent small line in the help panel: "Tu parles à une IA. Elle peut se tromper." only when AI answers.

## Refuse
Kicker labels above headings, nested cards, equal icon-card grids, big-number tiles, one-sided coloured borders, gradient
text, glass blur, emoji as icons, progress rings as filler, modals for ordinary steps, timers, lives, streak guilt.

## Check before done
Contrast 4.5:1; keyboard through a whole exercise; visible focus; labels tied to inputs; aria-live on results;
360, 768, 1280px; loading skeletons, empty and error states; reduced motion.
