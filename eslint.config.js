import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

const forbid = (files, group, message) => ({
  files,
  rules: { 'no-restricted-imports': ['error', { patterns: [{ group, message }] }] },
})

export default tseslint.config(
  { ignores: ['**/dist/', 'coverage/**', 'reference/', '.review/', '.claude/'] },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
  },
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@let-there-be/shared',
              allowTypeImports: true,
              allowImportNames: [
                'adviceOn',
                'brand',
                'confirmationHeader',
                'heartbeatMs',
                'idleHeader',
                'leastLength',
                'tuning',
              ],
              message:
                'Only types: a value from a file with schemas brings all of zod into the browser.',
            },
          ],
        },
      ],
    },
  },
  // The boundaries from docs/ARCHITECTURE.md, "Folders".
  forbid(
    ['apps/web/src/ui/**'],
    ['**/pages/**', '**/services/**', '**/sample/**', '**/app/**'],
    'Components in ui/ know nothing about pages, services or the shell.',
  ),
  forbid(
    ['apps/web/src/services/**'],
    ['../../services/*', '../*/index'],
    'One service never imports another.',
  ),
)
