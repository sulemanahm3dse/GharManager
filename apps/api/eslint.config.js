const node = require("@gharmanager/config/eslint/node");

/** @type {import("eslint").Linter.Config[]} */
module.exports = [
  ...node,
  {
    // Nest DI needs runtime imports for constructor-injected tokens even when
    // they only appear in type positions under emitDecoratorMetadata.
    rules: {
      "@typescript-eslint/consistent-type-imports": "off",
    },
  },
  {
    ignores: ["dist/**", "eslint.config.js", "jest.config.cjs"],
  },
];
