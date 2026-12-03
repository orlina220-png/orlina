import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Viewport prefetching of every visible link was the main source of Vercel requests.
    // Links prefetch on intent instead: import Link from '@/components/ui/IntentLink'.
    rules: {
      'no-restricted-imports': ['error', { paths: [{ name: 'next/link', importNames: ['default'], message: "Use Link from '@/components/ui/IntentLink' so links prefetch on intent, not on scroll (each prefetch is a billed Vercel request)." }] }],
    },
  },
  {
    files: ['scripts/open-next-windows.cjs'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  globalIgnores([
    ".next/**",
    ".open-next/**",
    ".wrangler/**",
    "outputs/**",
    "scratch/**",
    "out/**",
    "build/**",
    "next-env.d.ts"
  ])
]);
