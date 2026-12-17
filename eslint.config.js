import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      'apps/api/drizzle/**',
      'data/**',
      '.history/**',
      // Arquivos gerados por extensões do editor (fora do Git), não são código do projeto.
      '.github/modernize/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    // A camada de domínio não pode depender de nada externo (Clean Architecture).
    files: ['apps/api/src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../application/*', '../../application/*', '**/application/**'],
              message: 'domain não depende de application.',
            },
            {
              group: ['**/infrastructure/**', '**/presentation/**'],
              message: 'domain não depende de infra/presentation.',
            },
            {
              group: [
                'fastify',
                'drizzle-orm*',
                'better-sqlite3',
                'zod',
                '@benchcheck/*',
                'node:*',
              ],
              message: 'domain deve ser puro.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/api/src/application/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/infrastructure/**', '**/presentation/**'],
              message: 'application depende apenas de domain e de suas próprias ports.',
            },
            {
              group: ['fastify', 'drizzle-orm*', 'better-sqlite3'],
              message: 'application não conhece frameworks.',
            },
          ],
        },
      ],
    },
  },
);
