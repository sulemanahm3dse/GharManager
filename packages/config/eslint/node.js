const base = require("./base");

/** @type {import("eslint").Linter.Config[]} */
module.exports = [
  ...base,
  {
    files: ["**/controllers/**/*.ts", "**/services/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@prisma/client", "**/prisma.service", "**/generated/prisma*"],
              message:
                "Controllers and services must not import Prisma. Use the module repositories.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["**/domain/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@nestjs/*", "@prisma/client", "**/prisma.service"],
              message: "domain/ must stay pure: no NestJS or Prisma imports.",
            },
          ],
        },
      ],
    },
  },
];
