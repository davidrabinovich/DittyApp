import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

const gifLicense = readFileSync(new URL('./node_modules/gifuct-js/LICENSE', import.meta.url), 'utf8')

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Keep legacy demo assets out of distribution. Runtime media comes from the editor.
  publicDir: false,
  build: {
    rollupOptions: {
      output: {
        banner: chunk => chunk.name === 'animatedGif'
          ? `/*! gifuct-js and js-binary-schema-parser\n${gifLicense.trim()}\n*/`
          : '',
      },
    },
  },
})
