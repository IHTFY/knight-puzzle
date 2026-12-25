import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import { configs as sonarjsConfigs } from 'eslint-plugin-sonarjs';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    ignores: [
      '.local/**',
      'node_modules/**',
      'test-results/**',
      'playwright-report/**',
      'chessboard.js',
      'jquery.min.js',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  sonarjsConfigs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { allowDefaultCaseForExhaustiveSwitch: false, requireDefaultForNonUnion: true },
      ],
      '@typescript-eslint/consistent-type-assertions': [
        'error',
        { assertionStyle: 'as', objectLiteralTypeAssertions: 'never' },
      ],
      complexity: ['error', 6],
      'max-depth': ['error', 2],
      'no-nested-ternary': 'error',
      'sonarjs/cognitive-complexity': ['error', 6],
    },
  },
  {
    files: ['main.js'],
    languageOptions: {
      globals: {
        ...globals.browser,
        $: 'readonly',
        Chessboard: 'readonly',
      },
    },
  },
  {
    files: ['service-worker.js'],
    languageOptions: {
      globals: {
        ...globals.serviceworker,
      },
    },
  },
  {
    files: ['eslint.config.mjs', 'playwright.config.js', 'scripts/**/*.cjs', 'tests/*.cjs'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: ['tests/browser/**/*.cjs'],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
  },
  {
    // Page global from main.js read inside page.evaluate().
    files: ['tests/browser/launch.spec.cjs'],
    languageOptions: {
      globals: {
        firstInput: 'readonly',
      },
    },
  },
  {
    // Page globals from main.js called inside page.evaluate().
    files: ['tests/browser/results-ad.spec.cjs'],
    languageOptions: {
      globals: {
        inQVision: 'readonly',
        legalKnight: 'readonly',
        moveTo: 'readonly',
        targets: 'readonly',
      },
    },
  },
  {
    // Page globals from main.js used inside page.evaluate().
    files: ['tests/browser/drag-cancel.spec.cjs'],
    languageOptions: {
      globals: {
        t_start: 'readonly',
      },
    },
  },
  {
    // Page globals from main.js used inside page.evaluate().
    files: ['tests/browser/results-return.spec.cjs'],
    languageOptions: {
      globals: {
        currentSquare: 'readonly',
        inQVision: 'readonly',
        legalKnight: 'readonly',
        moveTo: 'readonly',
        targets: 'readonly',
      },
    },
  },
  {
    // Page globals from main.js used inside page.evaluate().
    files: ['tests/browser/route.spec.cjs'],
    languageOptions: {
      globals: {
        cachedRoute: 'readonly',
        flowGeometry: 'readonly',
        nextTarget: 'writable',
        targets: 'readonly',
      },
    },
  },
  {
    // Page globals from main.js used inside page.evaluate().
    files: ['tests/browser/stat-tip.spec.cjs'],
    languageOptions: {
      globals: {
        tipPinned: 'readonly',
      },
    },
  },
  {
    files: ['**/*.cjs', 'playwright.config.js'],
    rules: {
      // CommonJS files use `require()` as their module syntax (package has no `"type": "module"`).
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    // A test reads what it just built: a `!` on a missing element fails the test on the next line.
    files: ['tests/**/*.cjs'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    // Intentionally evaluates main.js, its ads snippet, or service-worker.js in an isolated node:vm context.
    files: ['tests/ads.test.cjs', 'tests/game.test.cjs', 'tests/service-worker.test.cjs'],
    rules: {
      'sonarjs/code-eval': 'off',
    },
  },
  // Existing JS files with checkJs type errors, tracked in #42.
  {
    files: [
      'main.js',
      'scripts/stamp-service-worker.cjs',
      'service-worker.js',
      'tests/ads.test.cjs',
      'tests/browser/ad-rail.spec.cjs',
      'tests/browser/fit.cjs',
      'tests/browser/large-text.spec.cjs',
      'tests/browser/launch.spec.cjs',
      'tests/browser/render-once.spec.cjs',
      'tests/browser/results-ad.spec.cjs',
      'tests/game.test.cjs',
      'tests/service-worker.test.cjs',
    ],
    rules: {
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-nocheck': 'allow-with-description', minimumDescriptionLength: 10 },
      ],
    },
  },
  // Existing ESLint violators listed by file with only the rules each file breaks, tracked in #42.
  {
    files: ['main.js'],
    rules: {
      '@typescript-eslint/no-confusing-void-expression': 'off',
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-unnecessary-condition': 'off',
      '@typescript-eslint/no-unnecessary-type-conversion': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/restrict-plus-operands': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
      '@typescript-eslint/use-unknown-in-catch-callback-variable': 'off',
      complexity: 'off',
      'max-depth': 'off',
      'no-nested-ternary': 'off',
      'sonarjs/cognitive-complexity': 'off',
      'sonarjs/different-types-comparison': 'off',
      'sonarjs/no-nested-assignment': 'off',
      'sonarjs/no-nested-conditional': 'off',
    },
  },
  {
    files: ['scripts/stamp-service-worker.cjs'],
    rules: {
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      'sonarjs/different-types-comparison': 'off',
      'sonarjs/prefer-regexp-exec': 'off',
    },
  },
  {
    files: ['service-worker.js'],
    rules: {
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      complexity: 'off',
      'sonarjs/post-message': 'off',
    },
  },
  {
    files: ['tests/ads.test.cjs'],
    rules: {
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/restrict-plus-operands': 'off',
      'sonarjs/no-nested-assignment': 'off',
      'sonarjs/prefer-regexp-exec': 'off',
    },
  },
  {
    files: ['tests/browser/ad-rail.spec.cjs'],
    rules: {
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
      'sonarjs/no-fixed-wait-in-tests': 'off',
    },
  },
  {
    files: ['tests/browser/fit.cjs'],
    rules: {
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/restrict-plus-operands': 'off',
    },
  },
  {
    files: ['tests/browser/launch.spec.cjs'],
    rules: {
      '@typescript-eslint/no-base-to-string': 'off',
      '@typescript-eslint/no-confusing-void-expression': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/restrict-plus-operands': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
      '@typescript-eslint/unbound-method': 'off',
      'sonarjs/no-fixed-wait-in-tests': 'off',
    },
  },
  {
    files: ['tests/browser/render-once.spec.cjs'],
    rules: {
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/restrict-plus-operands': 'off',
    },
  },
  {
    files: ['tests/browser/results-ad.spec.cjs'],
    rules: {
      '@typescript-eslint/no-confusing-void-expression': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/restrict-plus-operands': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
      'max-depth': 'off',
      'sonarjs/cognitive-complexity': 'off',
      'sonarjs/no-fixed-wait-in-tests': 'off',
      'sonarjs/prefer-specific-assertions': 'off',
    },
  },
  {
    files: ['tests/game.test.cjs'],
    rules: {
      '@typescript-eslint/no-confusing-void-expression': 'off',
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/restrict-plus-operands': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
      'max-depth': 'off',
      'sonarjs/cognitive-complexity': 'off',
    },
  },
  {
    files: ['tests/service-worker.test.cjs'],
    rules: {
      '@typescript-eslint/await-thenable': 'off',
      '@typescript-eslint/no-confusing-void-expression': 'off',
      '@typescript-eslint/no-extraneous-class': 'off',
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/restrict-plus-operands': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
      complexity: 'off',
      'sonarjs/cognitive-complexity': 'off',
    },
  },
);
