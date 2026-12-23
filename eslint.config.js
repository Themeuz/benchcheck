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
      // Saída do build do Vercel (gerada pelo `pnpm build:vercel`).
      '.vercel/**',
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
    // Nada de código montado a partir de texto em tempo de execução.
    rules: { 'no-eval': 'error', 'no-implied-eval': 'error', 'no-new-func': 'error' },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'Use o parser shared/lib/richText.ts; HTML cru abre brecha para XSS.',
        },
      ],
    },
  },
  {
    // SQL sempre parametrizado pelo Drizzle: nada de texto concatenado virando consulta.
    files: ['apps/api/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[object.name='sql'][property.name='raw']",
          message:
            'sql.raw() não escapa valores. Use os operadores do Drizzle ou sql`` com ${valor}.',
        },
        {
          selector: "MemberExpression[property.name='$client']",
          message: 'Acesse o banco pelo Drizzle, não pelo driver cru.',
        },
      ],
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
                '@libsql/*',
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
              group: ['fastify', 'drizzle-orm*', 'better-sqlite3', '@libsql/*'],
              message: 'application não conhece frameworks.',
            },
          ],
        },
      ],
    },
  },
);
