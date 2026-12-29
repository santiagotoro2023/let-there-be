import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { builtPages } from './house.ts'

/** A real build, with the pages under /dev in it: one page is then a few files, not hundreds. */
export default function build(): void {
  execFileSync(
    'node_modules/.bin/vite',
    ['build', '--mode', 'e2e', '--outDir', builtPages, '--emptyOutDir', '--logLevel', 'error'],
    { cwd: fileURLToPath(new URL('../apps/web/', import.meta.url)), stdio: 'inherit' },
  )
}
