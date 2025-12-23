import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.tsx"],
  sourcemap: false,
  dts: true,
  format: ["esm"],
  treeshake: true,
  minify: true,
  clean: true,
  external: ["react"],
});
