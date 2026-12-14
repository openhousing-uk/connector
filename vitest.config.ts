import { defineConfig } from "vitest/config";

// Unit tests. The golden tests have their own config (vitest.golden.config.ts).
export default defineConfig({
  test: { include: ["tests/*.test.ts"] },
});
