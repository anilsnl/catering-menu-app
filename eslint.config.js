import js from "@eslint/js";
import globals from "globals";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/.astro/**", "**/node_modules/**", "supabase/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { "react-hooks": reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  // Erişilebilirlik: statik JSX denetimi (çalışma zamanı denetimi: packages/ui/e2e, axe)
  { files: ["**/*.tsx"], ...jsxA11y.flatConfigs.strict },
  {
    files: ["infra/**/*.mjs"],
    languageOptions: { globals: globals.node },
  },
);
