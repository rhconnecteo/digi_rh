import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    watch: {
      usePolling: true,
    },
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:7001',
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (proxyRequest, request) => {
            const instance = process.env.VITE_APP_INSTANCE_ID || request.headers.host
            if (instance) proxyRequest.setHeader('X-FPR-Instance', instance)
          })
        },
      },
    },
  },
})
