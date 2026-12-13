import js from "@eslint/js";
import ts from "typescript-eslint";
export default ts.config(
  { ignores: [".hula-*/**", "dist/**", "node_modules/**", "coverage/**"] },
  js.configs.recommended,
  ...ts.configs.recommended,
);
