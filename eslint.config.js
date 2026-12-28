"use strict";
// Catches names that don't exist and things that are never used. Formatting is Prettier's job.
const globals = require("globals");
const rules = { "no-undef": "error", "no-unused-vars": ["error", { args: "none", caughtErrors: "none", varsIgnorePattern: "^_" }] };
module.exports = [
  {
    files: ["src/*.js", "art/*.js", "test/**/*.js", "art/*.js", "eslint.config.js"],
    languageOptions: { sourceType: "commonjs", ecmaVersion: 2023, globals: globals.node },
    rules,
  },
  {
    // what the tests run inside the page
    files: ["test/**/*.js"],
    languageOptions: { globals: globals.browser },
  },
  {
    // the page's script, joined from its chapters (npm run lint builds this file first): one scope, so it is checked as one
    files: [".lint/app.js"],
    languageOptions: { sourceType: "script", ecmaVersion: 2023, globals: globals.browser },
    rules,
  },
];
