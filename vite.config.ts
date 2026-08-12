import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  build: {
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules')) {
            if (id.includes('pdf-lib')) return 'pdf-core';
            if (id.includes('pdfjs-dist')) return 'pdf-viewer';
            if (id.includes('react') || id.includes('framer-motion') || id.includes('zustand')) return 'ui-vendor';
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
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
      manifest: {
        name: 'Slice PDF Studio', short_name: 'Slice Studio', start_url: '/', display: 'standalone',
        background_color: '#0f0f11', theme_color: '#0f0f11',
        icons: [{ src: 'icon-192.svg', sizes: '192x192', type: 'image/svg+xml' }, { src: 'icon-512.svg', sizes: '512x512', type: 'image/svg+xml' }],
      },
    }),
  ],
})
