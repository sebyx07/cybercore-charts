// The one rule of eslint.config.js that `bun lint` cannot run: it needs a type lookup bun does not
// offer, and any `{open && <Panel />}` would end `bun lint` with exit 2. ESLint runs it alone
// (`bun run lint:leaks`), on the files that have JSX.
import eslintReact from '@eslint-react/eslint-plugin';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig([
  {
    files: ['src/react/**/*.tsx', 'demo/src/**/*.tsx'],
    plugins: { '@eslint-react': eslintReact },
    languageOptions: {
      parser: tseslint.parser,
      // The demo imports the React adapter from its sources: one program has every file.
      parserOptions: { project: './demo/tsconfig.json', tsconfigRootDir: import.meta.dirname },
    },
    // The disable comments in these files name rules this run does not have.
    linterOptions: { noInlineConfig: true },
    rules: { '@eslint-react/no-leaked-conditional-rendering': 'error' },
  },
]);
