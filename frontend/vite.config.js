import { defineConfig } from 'vite';
import { paddleOcrAssets } from './scripts/paddle-ocr-assets.mjs';

function codespacesHosts(port) {
  const name = process.env.CODESPACE_NAME;
  const domain = process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN;
  return name && domain ? [`${name}-${port}.${domain}`] : [];
}

export default defineConfig({
  plugins: [paddleOcrAssets()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: codespacesHosts(5173),
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: true,
    allowedHosts: codespacesHosts(4173),
  },
});
