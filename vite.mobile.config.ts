import { defineConfig } from "vite";
import path from "node:path";

export default defineConfig({
  root: path.resolve(__dirname, "src/mobile"),
  base: "./",
  publicDir: path.resolve(__dirname, "src/mobile/public"),
  build: {
    outDir: path.resolve(__dirname, "dist-mobile"),
    emptyOutDir: true,
    target: "es2022",
  },
});
