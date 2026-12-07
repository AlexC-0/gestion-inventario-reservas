import js from '@eslint/js';
import ts from 'typescript-eslint';
export default ts.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '.local/**', '.playwright-mcp/**'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { languageOptions: { globals: { process:'readonly', console:'readonly', Buffer:'readonly', URL:'readonly', fetch:'readonly', setTimeout:'readonly', AbortSignal:'readonly' } } },
);
