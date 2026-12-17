const nextConfig = require("@gharmanager/config/eslint/next");

/** @type {import("eslint").Linter.Config[]} */
module.exports = [
  ...nextConfig,
  {
    ignores: [
      ".next/**",
      "e2e/**",
      "next-env.d.ts",
      "playwright.config.ts",
      "vitest.config.ts",
      "eslint.config.js",
      "next.config.ts",
      "tailwind.config.ts",
      "postcss.config.mjs",
      "**/*.test.ts",
      "**/*.test.tsx",
    ],
  },
];
