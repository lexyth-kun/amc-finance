// Node 24. Preview the actual Pages API against disposable, in-memory SQLite.
import { preview } from 'vite';
import { createTestDb } from '../tests/helpers.ts';
import { onRequest } from '../functions/api/[[route]].ts';

const env = { DB: createTestDb(), REGISTRATION_OPEN: 'true' };
const server = await preview({
  configFile: false,
  build: { outDir: '.data/preview' },
  preview: { host: '127.0.0.1', port: 4380, strictPort: true },
  plugins: [
    {
      name: 'utuh-local-sqlite',
      configurePreviewServer(vite) {
        vite.middlewares.use(async (req, res, next) => {
          if (!req.url?.startsWith('/api/')) return next();
          try {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const request = new Request('http://127.0.0.1:4380' + req.url, {
              method: req.method,
              headers: req.headers,
              body: chunks.length ? Buffer.concat(chunks) : undefined,
            });
            const response = await onRequest({ request, env });
            res.writeHead(response.status, Object.fromEntries(response.headers));
            res.end(Buffer.from(await response.arrayBuffer()));
          } catch (error) {
            next(error);
          }
        });
      },
    },
  ],
});
server.printUrls();
