import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  build: {
    chunkSizeWarningLimit: 500,
    minify: 'terser',
    terserOptions: {
      compress: {
        drop_debugger: true,
        // Keep console.warn/console.error so production failures remain diagnosable.
        pure_funcs: ['console.log', 'console.info', 'console.debug']
      },
      format: {
        comments: false
      }
    },
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules')) {
            if (id.includes('pdf-lib')) return 'pdf-core';
            if (id.includes('pdfjs-dist')) return 'pdf-viewer';
            if (id.includes('react') || id.includes('framer-motion') || id.includes('zustand')) return 'ui-vendor';
            if (id.includes('docx')) return 'vendor-docx';
            if (id.includes('xlsx')) return 'vendor-xlsx';
            if (id.includes('pptxgenjs')) return 'vendor-pptxgenjs';
            if (id.includes('tesseract.js')) return 'vendor-tesseract';
            if (id.includes('mammoth')) return 'vendor-mammoth';
            return 'vendor';
          }
        }
      }
    }
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // OCR WASM assets are 3-5 MB; traineddata files are ~25 MB. Precache them so offline OCR works.
        maximumFileSizeToCacheInBytes: 30 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest,woff2,wasm,mjs,traineddata}'],
      },
      manifest: {
        name: 'Slice PDF Studio', short_name: 'Slice', start_url: '/', display: 'standalone',
        background_color: '#0f0f11', theme_color: '#0f0f11',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
      },
    }),
  ],
})
