const path = require('node:path');
const js = require('@eslint/js');
const { includeIgnoreFile } = require('eslint/config');
const globals = require('globals');

module.exports = [
  js.configs.recommended,
  {
    // High-signal correctness rules across all linted files.
    rules: {
      eqeqeq: ['error', 'smart'],
      'no-var': 'error',
      'prefer-const': 'error',
      'no-shadow': 'warn',
      'no-throw-literal': 'error'
    }
  },
  // Anything git ignores is generated, downloaded or scratch: never lint it.
  includeIgnoreFile(path.join(__dirname, '.gitignore')),
  {
    // The userscript template has intentional /*__...__*/ placeholders and is
    // only valid after assembly.
    ignores: ['src/userscript.template.js']
  },
  {
    // Shared modules: run inlined in the browser AND required under Node, so
    // both sets of globals apply (module/document/location/window/...).
    files: ['src/matcher.js', 'src/adapters.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: { ...globals.browser, ...globals.commonjs }
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-empty': ['error', { allowEmptyCatch: true }]
    }
  },
  {
    files: ['tests/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: { ...globals.node }
    }
  },
  {
    files: ['tests/browser.test.js'],
    languageOptions: { globals: { ...globals.browser } }
  },
  {
    files: ['tools/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      // browser globals too: page.evaluate() callbacks run in the page context.
      globals: { ...globals.node, ...globals.browser }
    }
  },
  {
    // CommonJS build scripts (the Tweakers custom-CSS generator + parser).
    files: ['tools/**/*.cjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: { ...globals.node }
    }
  },
  {
    // Browser console scripts (e.g. PCPP in-browser console auditor).
    files: ['tools/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: { ...globals.browser }
    }
  },
  {
    files: ['eslint.config.js'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } }
  }
];
