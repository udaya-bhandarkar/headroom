import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

/** Writes sw.js with the exact files of this build, so the app opens offline. */
const offline = {
  name: 'offline', apply: 'build', enforce: 'post',
  generateBundle(_, bundle) {
    const files = ['./', ...Object.keys(bundle).filter(f => f !== 'index.html'), ...readdirSync('public')]
    const hash = createHash('sha256').update(files.join()).update(readFileSync('index.html')).update(readFileSync('src/sw.js'))
    for (const f of readdirSync('public')) hash.update(readFileSync(`public/${f}`))
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync('src/sw.js', 'utf8').replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', hash.digest('hex').slice(0, 10)) })
  },
}
export default defineConfig({ base: './', plugins: [react(), tailwindcss(), offline] })
