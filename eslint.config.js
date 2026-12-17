import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  {
    // Copied unchanged from SimplyFly's frontend, where the same code and rule apply; kept identical on purpose.
    files: [
      'src/context/AuthService.ts',
      'src/service/crypto.ts',
      'src/auth/AuthRedirect.tsx',
      'src/pages/login/**',
      'src/pages/layout/**',
      'src/pages/forgotpasswordpage/**',
    ],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
)
