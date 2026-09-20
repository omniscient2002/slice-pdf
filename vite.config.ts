import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  build: {
    // Ship source maps so large first-party bundles are auditable (Lighthouse
    // best-practices) and errors are debuggable in production.
    sourcemap: true,
    // Never preload the heavy PDF engines. They are only needed once a file is
    // opened; preloading them wasted ~320 KB on every page load.
    modulePreload: {
      polyfill: true,
      resolveDependencies: (_filename: string, deps: string[]) =>
        deps.filter((dep) => !/pdf-(core|viewer)/.test(dep)),
    },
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
        // Keep ONLY React on the first-load critical path. Everything else —
        // framer-motion, lucide, sonner, react-dropzone, dnd-kit, pdf-lib,
        // pdf.js, docx, xlsx, tesseract — is auto-chunked so it loads with the
        // lazy view that needs it. (A single "vendor" chunk previously dragged
        // the PDF engines in; full auto-chunking fragmented lucide into
        // per-icon chunks, so lucide is grouped explicitly.)
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return
          if (/node_modules\/(react|react-dom|scheduler|zustand)\//.test(id)) return 'react-vendor'
          if (id.includes('lucide-react')) return 'icons'
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // Precache only the app shell (HTML/icons/manifest). Everything else —
        // tool chunks, PDF engines, fonts and OCR data — is cached at runtime on
        // first use, so a first visit is not competing with a multi-megabyte
        // background download. Offline still works after each asset is used once.
        maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
        globPatterns: ['**/*.{html,ico,svg,webmanifest}'],
        globIgnores: ['ocr/**'],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/.*\.(js|css|woff2?|ttf)$/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'app-assets',
              expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] }
            }
          },
          {
            urlPattern: /\/ocr\/.*/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'ocr-assets',
              expiration: { maxEntries: 24, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] }
            }
          }
        ],
      },
      manifest: {
        name: 'Slice PDF Studio', short_name: 'Slice', start_url: '/', display: 'standalone',
        background_color: '#17181F', theme_color: '#17181F',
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
