import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// The development and preview servers use the same handler as Vercel.
function studioApi(server) {
  server.middlewares.use(async (req, res, next) => {
    if (req.url.split('?')[0] !== '/api/studio') return next();
    req.localPreview = !process.env.VERCEL && /^(localhost|127[.]0[.]0[.]1|\[::1\])(:\d+)?$/.test(req.headers.host);
    try {
      const { default: handler } = await import(pathToFileURL(resolve(process.cwd(), 'api/studio.js')).href);
      await handler(req, res);
    } catch (error) { next(error); }
  });
}
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['MONGODB_URI', 'JWT_SECRET', 'CLOUDINARY_']);
  for (const [name, value] of Object.entries(env)) process.env[name] ??= value;
  return {
    plugins: [react(), { name: 'studio-api', configureServer: studioApi, configurePreviewServer: studioApi }],
    server: { cors: false, fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/server/**', '**/api/**', '**/scripts/**', '**/media-src/**'] } },
    build: { chunkSizeWarningLimit: 700 },
  };
});
