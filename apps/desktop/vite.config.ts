import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: "renderer",
  // The workspace may contain a second Vite copy under Electron's app package;
  // React's plugin contract is compatible across the supported Vite 5/6 range.
  plugins: [react() as any],
  server: { port: 5174, strictPort: true },
  build: { outDir: "../dist/renderer", emptyOutDir: true }
});
