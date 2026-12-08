import cloudflare from '@cloudflare/oxlint-config';
import { defineConfig } from 'oxlint';

// Baseline: rules the preset adds that the code does not satisfy yet are off, to be
// switched on one at a time.
export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: cloudflare.ignorePatterns,
  rules: {
    'unicorn/no-new-array': 'off',
    'eslint/curly': 'off',
    'eslint/no-console': 'off',
    'eslint/no-promise-executor-return': 'off',
    'eslint/no-useless-assignment': 'off',
    'eslint/prefer-const': 'off',
    'import/no-namespace': 'off',
    'quality/no-array-filter-map': 'off',
    'quality/no-conditional-empty-object-spread': 'off',
    'typescript/await-thenable': 'off',
    'typescript/no-floating-promises': 'off',
    'typescript/no-misused-promises': 'off',
    'typescript/require-array-sort-compare': 'off',
    'typescript/use-unknown-in-catch-callback-variable': 'off',
    'unicorn/catch-error-name': 'off',
    'unicorn/consistent-function-scoping': 'off',
    'unicorn/numeric-separators-style': 'off',
    'unicorn/prefer-at': 'off',
    'unicorn/prefer-dom-node-append': 'off',
    'unicorn/prefer-import-meta-properties': 'off',
    'unicorn/prefer-node-protocol': 'off',
    'unicorn/prefer-number-properties': 'off',
    'unicorn/prefer-string-replace-all': 'off'
  }
});
