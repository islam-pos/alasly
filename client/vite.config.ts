import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const productionApiUrl = 'https://alasly.top/api';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiBaseUrl = env.VITE_API_BASE_URL
    || (mode === 'mobile' || mode === 'desktop' ? productionApiUrl : undefined);

  return {
    base: mode === 'desktop' ? './' : '/',
    plugins: [
      react(),
      VitePWA({
        disable: mode === 'desktop',
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        manifest: {
          id: '/',
          name: 'الأصلي لإدارة مراكز صيانة السيارات',
          short_name: 'الأصلي',
          description: 'نظام إدارة مراكز صيانة السيارات وقطع الغيار',
          lang: 'ar',
          dir: 'rtl',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'any',
          background_color: '#f8fafc',
          theme_color: '#0369a1',
          categories: ['business', 'productivity'],
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
          shortcuts: [
            { name: 'نقطة البيع', short_name: 'نقطة البيع', url: '/pos', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
            { name: 'المخزون', short_name: 'المخزون', url: '/warehouses', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
            { name: 'أوامر الإصلاح', short_name: 'الورشة', url: '/workshop/job-cards', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{css,html,ico,js,png,svg,webmanifest,woff2}'],
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api\//],
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    define: apiBaseUrl
      ? { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(apiBaseUrl) }
      : {},
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('/node_modules/recharts/') || id.includes('/node_modules/d3-')) {
              return 'charts';
            }
            if (id.includes('/node_modules/pdfjs-dist/')) {
              return 'pdf';
            }
            if (id.includes('/node_modules/react/') || id.includes('/node_modules/react-dom/') || id.includes('/node_modules/react-router')) {
              return 'react-vendor';
            }
            if (id.includes('/node_modules/lucide-react/')) {
              return 'icons';
            }
            if (id.includes('/node_modules/@zxing/') || id.includes('/node_modules/jsbarcode/')) {
              return 'barcode';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://localhost:5000',
          changeOrigin: true,
        },
      },
    },
  };
});
