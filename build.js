import fs from 'node:fs'
import path from 'node:path'
import { build } from 'esbuild'

const result = await build({
  entryPoints: ['src/entry.js'],
  outfile: 'dist/index.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  minify: true,
  keepNames: true,
  treeShaking: true,
  legalComments: 'linked',
  metafile: true,
  external: ['sharp', 'jimp', 'link-preview-js', 'audio-decode', 'better-sqlite3'],
  banner: { js: "import{createRequire as __cr}from'module';const require=__cr(import.meta.url);" }
})

fs.writeFileSync('meta.json', JSON.stringify(result.metafile))

// baileys-core loads its Rust core from ./wasm/*.wasm next to the bundle
const wasmDir = path.join('node_modules', 'baileys-core', 'dist', 'wasm')
fs.mkdirSync(path.join('dist', 'wasm'), { recursive: true })
for (const file of fs.readdirSync(wasmDir)) {
  fs.copyFileSync(path.join(wasmDir, file), path.join('dist', 'wasm', file))
}
