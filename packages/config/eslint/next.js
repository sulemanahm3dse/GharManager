const base = require("./base");
const boundaries = require("eslint-plugin-boundaries");

/** @type {import("eslint").Linter.Config[]} */
module.exports = [
  ...base,
  {
    plugins: {
      boundaries,
    },
    settings: {
      "boundaries/include": ["src/**/*"],
      "boundaries/elements": [
        { type: "app", pattern: "src/app/**" },
        { type: "feature", pattern: "src/features/*", capture: ["feature"] },
        { type: "components", pattern: "src/components/**" },
        { type: "lib", pattern: "src/lib/**" },
        { type: "providers", pattern: "src/providers/**" },
        { type: "hooks", pattern: "src/hooks/**" },
        { type: "config", pattern: "src/config/**" },
        { type: "testing", pattern: "src/testing/**" },
      ],
    },
    rules: {
      "boundaries/element-types": [
        "error",
        {
          default: "disallow",
          rules: [
            {
              from: "app",
              allow: ["feature", "components", "lib", "providers", "hooks", "config"],
            },
            {
              from: "feature",
              allow: ["components", "lib", "hooks", "config", "providers"],
            },
            {
              from: "components",
              allow: ["lib", "hooks", "config"],
            },
            {
              from: "providers",
              allow: ["lib", "hooks", "config", "components"],
            },
            {
              from: "hooks",
              allow: ["lib", "config"],
            },
            {
              from: "lib",
              allow: ["config"],
            },
            {
              from: "config",
              allow: [],
            },
            {
              from: "testing",
              allow: ["feature", "components", "lib", "providers", "hooks", "config"],
            },
          ],
        },
      ],
      "boundaries/no-unknown": "off",
      "boundaries/no-unknown-files": "off",
    },
  },
];
