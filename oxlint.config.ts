import cloudflare from '@cloudflare/oxlint-config';
import { defineConfig } from 'oxlint';

// Baseline: rules the preset adds that the code does not satisfy yet are off, to be
// switched on one at a time.
export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: cloudflare.ignorePatterns,
  overrides: [
    {
      files: ['src/scene/**/*.js'],
      rules: {
        // Three.js idiomatic namespace import (import * as THREE from 'three').
        'import/no-namespace': 'off'
      }
    },
    {
      files: ['scripts/**/*.mjs'],
      rules: {
        // The build script reports what it built.
        'eslint/no-console': 'off'
      }
    }
  ]
});
