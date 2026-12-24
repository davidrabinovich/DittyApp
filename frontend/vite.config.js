import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Keep legacy demo assets out of distribution. Runtime media comes from the editor.
  publicDir: false,
})
