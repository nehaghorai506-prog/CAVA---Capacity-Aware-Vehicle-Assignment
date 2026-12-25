import tseslint from "typescript-eslint";
export default tseslint.config(...tseslint.configs.recommended, {
  ignores: ["dist"],
  rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }] },
}, {
  files: ["test/**/*.ts"],
  rules: { "@typescript-eslint/no-explicit-any": "off" },
});
