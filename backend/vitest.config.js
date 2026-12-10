import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Los tests de integración comparten una base: se ejecutan en serie
    fileParallelism: false,
  },
});
