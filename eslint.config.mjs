import js from '@eslint/js';
import json from '@eslint/json';
import globals from 'globals';

export default [
  {
    files: ['**/*.{js,mjs,cjs}'],
    ...js.configs.recommended,
    languageOptions: {
      globals: globals.nodeBuiltin,
    },
  },
  {
    files: ['index.js', '**/*.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
    },
  },
  {
    files: ['**/*.json'],
    plugins: { json },
    language: 'json/json',
    rules: json.configs.recommended.rules,
  },
  {
    files: ['package-lock.json'],
    // npm uses an empty key for the root package.
    rules: { 'json/no-empty-keys': 'off' },
  },
];
