import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "coverage/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/no-non-null-assertion": "off",
      "no-console": "error",
    },
  },
  { files: ["scripts/**"], rules: { "no-console": "off" } },
  // stdout is the protocol channel: the local server may only write to stderr.
  { files: ["src/stdio.ts"], rules: { "no-console": ["error", { allow: ["error"] }] } },
  // The hosted server logs one line per request, of the kind its LogLine type allows (SPEC.md, principle 2).
  { files: ["src/hosted.ts"], rules: { "no-console": ["error", { allow: ["log"] }] } },
  {
    // Answering needs no network, files or clock of its own (SPEC.md, principle 7): time comes from the server's now().
    files: ["src/**/*.ts"],
    ignores: ["src/stdio.ts", "src/server.ts", "src/http.ts", "src/hosted.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: "Use the server's now(), so tests can fix the time." },
        { selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']", message: "Use the server's now(), so tests can fix the time." },
        { selector: "CallExpression[callee.name='fetch']", message: "No network calls when answering: the data is bundled." },
      ],
      "no-restricted-imports": ["error", { patterns: [{ group: ["node:*", "fs", "path", "http", "https"], message: "Tools don't read files or use the network." }] }],
    },
  },
);
