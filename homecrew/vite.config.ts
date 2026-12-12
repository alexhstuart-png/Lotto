import react from '@vitejs/plugin-react'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'
import { APP_DESCRIPTION, APP_FULL_NAME, APP_NAME } from './src/lib/brand.ts'

/** Public address of the app (VITE_APP_URL), no trailing slash, or '' in local dev. */
function appUrl(mode: string): string {
  return (loadEnv(mode, process.cwd(), 'VITE_').VITE_APP_URL ?? '').trim().replace(/\/+$/, '')
}

/** Fills the product name placeholders in index.html from brand.ts, and the canonical link from VITE_APP_URL. */
function brandHtml(url: string): Plugin {
  return {
    name: 'homecrew-brand-html',
    transformIndexHtml(html) {
      return html
        .replace(/%APP_NAME%/g, APP_NAME)
        .replace(/%APP_FULL_NAME%/g, APP_FULL_NAME)
        .replace(/%APP_DESCRIPTION%/g, APP_DESCRIPTION)
        .replace('<!--canonical-->', url ? `<link rel="canonical" href="${url}/" />` : '')
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const url = appUrl(mode)
  return {
    plugins: [
      react(),
      brandHtml(url),
      VitePWA({
        registerType: 'autoUpdate',
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        },
        includeAssets: ['icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'],
        manifest: {
          name: APP_FULL_NAME,
          short_name: APP_NAME,
          description: APP_DESCRIPTION,
          theme_color: '#2f6fd0',
          background_color: '#f6f7fb',
          display: 'standalone',
          // The app lives on its own subdomain; start_url and scope follow VITE_APP_URL.
          start_url: url ? `${url}/` : '/',
          scope: url ? `${url}/` : '/',
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
      }),
    ],
    build: {
      target: 'es2020',
      sourcemap: false,
      rollupOptions: {
        output: {
          // Vendor code changes rarely; keep it in its own long-cached chunks.
          manualChunks(id: string) {
            if (id.includes('node_modules/@supabase/')) return 'supabase'
            if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react'
            return undefined
          },
        },
      },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  }
})
