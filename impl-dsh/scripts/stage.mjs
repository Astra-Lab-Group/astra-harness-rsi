// Run only in a disposable DSH source export, never a working checkout.
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
const src = resolve(import.meta.dirname, '..')
const dest = 'packages/astra/rsi'
if (existsSync('.git') || !existsSync('scripts/generate-typert.ts')) throw Error('Expected a disposable DSH export')
const manifest = JSON.parse(readFileSync(join(src, 'package.json'), 'utf8'))
const base = JSON.parse(readFileSync('packages/api/gateway/package.json', 'utf8'))
if (base.version !== manifest.dependencies[base.name]) throw Error('DSH gateway version mismatch')
mkdirSync(dest, { recursive: true })
for (const file of ['src', 'tsdown.config.ts', 'tsconfig.client.json', 'cordis.patch.yml']) cpSync(join(src, file), join(dest, file), { recursive: true })
cpSync(join(src, 'tsconfig.dsh.json'), join(dest, 'tsconfig.json'))
for (const name of Object.keys(manifest.dependencies)) if (name.startsWith('@deepseek-ai/')) manifest.dependencies[name] = 'workspace:*'
writeFileSync(join(dest, 'package.json'), JSON.stringify(manifest, null, 2))
for (const [face, suffix] of [['host', ''], ['client', '/tsconfig.client.json']]) {
  const path = `tsconfig.${face}.json`
  const text = readFileSync(path, 'utf8')
  const ref = `"./${dest}${suffix}"`
  if (!text.includes(ref)) {
    if (!text.includes('"references": [')) throw Error(`Missing references in ${path}`)
    writeFileSync(path, text.replace('"references": [', `"references": [\n    { "path": ${ref} },`))
  }
}
