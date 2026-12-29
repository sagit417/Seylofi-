// Offline fixture only. This builds into a separate temporary directory and leaves dist untouched.
import { build } from 'vite'
import { fileURLToPath } from 'node:url'

await build({
  resolve: { alias: { '@privy-io/react-auth': fileURLToPath(new URL('./smoke-privy.tsx', import.meta.url)) } },
  build: { outDir: 'node_modules/.smoke-dist', emptyOutDir: true },
})
