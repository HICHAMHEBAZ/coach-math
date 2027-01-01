// npm run db-secret: makes DB_SECRET, writes it in .env (never shown) and prints the line that stores its fingerprint in the database.
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const path = join(import.meta.dirname, '.env')
let env = existsSync(path) ? readFileSync(path, 'utf8') : ''
let secret = /^DB_SECRET=(\S+)/m.exec(env)?.[1]
if (!secret) {
  secret = randomBytes(32).toString('base64url')
  env = /^DB_SECRET=.*$/m.test(env) ? env.replace(/^DB_SECRET=.*$/m, `DB_SECRET=${secret}`) : `${env.trimEnd()}\n\nDB_SECRET=${secret}\n`
  writeFileSync(path, env.trimStart())
  console.log('DB_SECRET est dans .env.')
} else console.log('DB_SECRET était déjà dans .env : il ne change pas.')
console.log('À exécuter dans la base (une empreinte, pas le secret) :\n')
console.log(`insert into maths_coach.secret (hash) values ('\\x${createHash('sha256').update(secret).digest('hex')}') on conflict do nothing;`)
