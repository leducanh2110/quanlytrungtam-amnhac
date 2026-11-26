import { defineConfig, loadEnv } from 'vite'
import process from 'node:process'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import seoAssets, { seoBuildConfig } from './scripts/seo.mjs'

export default defineConfig(({ mode }) => {
  const seo = seoBuildConfig({ ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env });
  return {
    plugins: [react(), tailwindcss(), seoAssets(seo)],
    define: { 'import.meta.env.VITE_SITE_URL': JSON.stringify(seo.origin), 'import.meta.env.VITE_SEO_PREVIEW': JSON.stringify(seo.preview) },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://localhost:5000',
          changeOrigin: true,
        },
        '/uploads': {
          target: 'http://localhost:5000',
          changeOrigin: true,
        },
        '/sitemap.xml': {
          target: 'http://localhost:5000',
          changeOrigin: true,
          rewrite: () => '/api/seo/sitemap.xml',
        },
      },
    },
  }
})
