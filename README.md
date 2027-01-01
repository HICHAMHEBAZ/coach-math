# Maths coach (3AC, semester 1)

Lessons, exercises, games, photo of a school exercise, and a coach who listens and answers in Darija.
Node server (`api/`), React page (`web/`), exercises (`content/`). Rules between the parts: `docs/contract.md`.

## On this computer

Double-click `start.cmd`, then open http://localhost:8000. Settings are in `.env` (copy `.env.example`).
AI jobs are off until `OPENROUTER_API_KEY` is filled in.

| Command | What it does |
|---|---|
| `npm run check` | types, lint, tests |
| `npm run bundle` | builds `dist/` |
| `node api/validate.ts` | checks every exercise |
| `node api/darija-check.ts ask` or `speak` | 12 written answers, or 3 sound files, to judge the Darija (paid, less than a cent) |

`npm run build` is for AI Studio only: it replaces the code with the one on GitHub, and refuses to run in a git checkout.
Any page with `?mock=1` runs without a server while developing (`npm run dev:web`).

## Database (Supabase)

1. Run `supabase/schema.sql` in the project, once.
2. `npm run db-secret` writes `DB_SECRET` in `.env` and prints one line of SQL (a fingerprint). Run that line in the project.
3. Put the project's address and its public (publishable) key in `DATABASE`, in `api/settings.ts`. Neither is a secret.

Nobody can read the tables with the public key: only two functions are open, and both ask for `DB_SECRET`.
A free Supabase project is paused after a week without use: restore it from its dashboard.

## Google AI Studio

Once:

1. Build mode, "+", "Import from GitHub", this repository. Import it one time only.
2. Settings, Secrets:

| Secret | Value |
|---|---|
| `OPENROUTER_API_KEY` | a key with a credit limit |
| `ACCESS_CODE` | a code you choose, 8 characters at least. The app stays closed without it |
| `DB_SECRET` | the value in `.env`. Without it, progress is lost at each restart |
| `GITHUB_PULL_TOKEN` | fine-grained token, this repository, Contents: read. Without it, a publish keeps the code AI Studio already has |
| `PARENT_PIN` | optional, code of the parent page |

3. Publish.

To update: push to `main`, then publish again. The build step (`pull.mjs`) downloads `main`; `/version.json` on the
published app names the commit that is live. Code edited inside AI Studio is replaced. Never force push from there.

Close the AI Studio preview while the published app is used: both write to the same database.

## Voice

He taps once and speaks. The recording stops by itself 1.1 s after his last word, a short "let me see" plays at once, and
each sentence is checked, shown and spoken as soon as it is written. The server log gives the real times (`voix (ms)`).
