import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      // La carga de datos al montar (fetch en useEffect) es el patrón de todo
      // el proyecto; se deja como advertencia hasta migrar a una capa de datos
      // (p. ej. TanStack Query) en una fase posterior.
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
])
