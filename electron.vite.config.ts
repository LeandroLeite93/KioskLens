import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

const rendererRoot = resolve(__dirname, 'apps/desktop/renderer')

export default defineConfig({
  main: {
    resolve: { alias: {
      '@kiosklens/device-core': resolve(__dirname, 'packages/device-core/src/index.ts'),
      '@kiosklens/neo-protocol': resolve(__dirname, 'packages/neo-protocol/src/index.ts'),
      '@kiosklens/capture-core': resolve(__dirname, 'packages/capture-core/src/index.ts')
    } },
    ssr: { noExternal: ['@kiosklens/device-core', '@kiosklens/neo-protocol', '@kiosklens/capture-core'] },
    build: { rollupOptions: { input: resolve(__dirname, 'apps/desktop/electron/main.ts'), external: ['node-hid'] } }
  },
  preload: { build: { rollupOptions: { input: resolve(__dirname, 'apps/desktop/electron/preload.ts') } } },
  renderer: {
    root: rendererRoot,
    plugins: [react()],
    server: { port: 5173, strictPort: true },
    build: { rollupOptions: { input: resolve(rendererRoot, 'index.html') } }
  }
})
