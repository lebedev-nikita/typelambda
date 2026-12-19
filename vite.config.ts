import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: ["./src/index.ts"],
    dts: true,
    format: ["esm"],
    sourcemap: true,
  },
  test: {
    typecheck: {
      enabled: true,
      tsconfig: "./tsconfig.json",
    },
  },
  lint: {
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  fmt: {},
});
