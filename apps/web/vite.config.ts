import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const apiProxyOrigin = process.env.API_PROXY_ORIGIN ?? 'http://localhost:5174';

function configureApiProxy(proxy: import('http-proxy').Server) {
  proxy.on('proxyReq', (proxyRequest) => {
    proxyRequest.setHeader('origin', apiProxyOrigin);
  });
}

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
    proxy: {
      '/v1': { target: 'http://127.0.0.1:3000', configure: configureApiProxy },
      '/health': { target: 'http://127.0.0.1:3000', configure: configureApiProxy },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/@mui/icons-material/')) return 'mui-icons';
          if (id.includes('/node_modules/@mui/material/') || id.includes('/node_modules/@emotion/')) return 'mui';
          if (id.includes('/node_modules/react/') || id.includes('/node_modules/react-dom/')) return 'react';
        },
      },
    },
  },
});
