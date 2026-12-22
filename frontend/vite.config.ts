import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // «prompt»: la versión nueva espera a que Felipe pulse «Actualizar» (nunca recarga sola con un formulario abierto).
      registerType: 'prompt',
      // El registro lo hace el hook `useRegisterSW` (app/AvisoVersionNueva.tsx), no un script inyectado.
      injectRegister: false,
      // Sin `devOptions`: el service worker queda apagado en `npm run dev`. Se prueba con `npm run build && npm run preview`.
      manifest: {
        id: '/',
        name: 'AGoals',
        short_name: 'AGoals',
        description: 'Agenda diaria, calendario, objetivos, proyectos e ideas en un solo lugar.',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        // El manifest no lee variables CSS: copia de --bg y --side de src/index.css (modo claro).
        background_color: '#f3ecdd',
        theme_color: '#ece2ce',
        // Atajo (mantener pulsado el ícono): abre directo la hoja de una idea nueva. Sin sesión pasa por el login y vuelve.
        shortcuts: [{ name: 'Nueva idea', short_name: 'Nueva idea', url: '/ideas/nueva', icons: [{ src: '/pwa-192.png', sizes: '192x192', type: 'image/png' }] }],
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // SOLO la interfaz. Sin woff: todo navegador con service worker lee woff2 y el woff sería un duplicado.
        globPatterns: ['**/*.{js,css,html,png,woff2}'],
        // Valor por defecto (2 MiB), explícito: un archivo mayor quedaría fuera del precache con solo un aviso.
        maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
        navigateFallback: 'index.html',
        // /api NUNCA se sirve desde el service worker. Tampoco hay `runtimeCaching`: una petición a /api
        // no coincide con ninguna ruta de Workbox y va directa a la red, con sus cookies.
        navigateFallbackDenylist: [/^\/api(\/|$)/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    // El frontend usa rutas relativas (/api/...): el proxy evita CORS y no toca Spring.
    proxy: {
      '/api': 'http://localhost:8080',
    },
  },
})
