import { defineConfig } from "vite";

export default defineConfig({
  base: "/VanguardBulwark/",
  build: {
    outDir: "website",
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    host: "0.0.0.0",
    port: 4174,
  },
  preview: {
    host: "0.0.0.0",
    port: 4174,
  },
});
