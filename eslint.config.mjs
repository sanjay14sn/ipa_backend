// @ts-check
import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.jest },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      // Re-enabled: the lazy require() calls this was disabled for were all
      // cycle workarounds, and the module graph is now acyclic.
      "@typescript-eslint/no-require-imports": "error",
    },
  },
  {
    // Specs use require('fs') so jest.spyOn patches the same module instance the
    // code under test holds. The ban above exists to stop cycle workarounds in
    // src/, which is where it still applies.
    files: ["test/**/*.ts"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    ignores: ["dist/**", "node_modules/**", "coverage/**", "jest.config.js"],
  },
);
