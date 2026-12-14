import { defineConfig } from "vitest/config";

// The golden tests: every Housing clocks and Housing updates case, through the tools.
export default defineConfig({
  test: { include: ["tests/golden/**/*.test.ts"] },
});
