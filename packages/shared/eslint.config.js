const base = require("@gharmanager/config/eslint/base");

/** @type {import("eslint").Linter.Config[]} */
module.exports = [
  ...base,
  {
    ignores: ["dist/**", "eslint.config.js", "vitest.config.ts", "**/*.test.ts"],
  },
];
