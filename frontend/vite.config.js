import { Buffer } from 'node:buffer'
import { gunzipSync } from 'node:zlib'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

const gifLicense = readFileSync(new URL('./node_modules/gifuct-js/LICENSE', import.meta.url), 'utf8')

// phonemizer 1.2.1 waits forever when WKWebView cannot iterate ReadableStream.
// Unpack its embedded eSpeak data here, preserving the package's own byte decoder.
const unpackDictionary = {
  name: 'unpack-espeak-dictionary',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('/phonemizer/dist/phonemizer.js')) return
    const loader = /"(H4sI[A-Za-z0-9+/=]+)"\),e=new Blob\(\[A\]\)\.stream\(\)\.pipeThrough\(new DecompressionStream\("gzip"\)\),C=\[\];for await\(const A of e\)C\.push\(A\);const a=await new Blob\(C\)\.arrayBuffer\(\);/
    const match = loader.exec(code)
    if (!match) this.error('The phonemizer dictionary loader changed. Review its iOS compatibility.')
    const data = gunzipSync(Buffer.from(match[1], 'base64')).toString('base64')
    return code.replace(match[0], '"' + data + '");const a=A.buffer;')
  },
}

export default defineConfig({
  plugins: [unpackDictionary, react()],
  optimizeDeps: { exclude: ['phonemizer'] },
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
