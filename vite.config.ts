import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Slice PDF', short_name: 'Slice PDF', start_url: '/', display: 'standalone',
        background_color: '#0f0f11', theme_color: '#0f0f11',
        icons: [{ src: 'icon-192.svg', sizes: '192x192', type: 'image/svg+xml' }, { src: 'icon-512.svg', sizes: '512x512', type: 'image/svg+xml' }],
      },
    }),
  ],
})
