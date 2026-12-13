import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const dist = resolve(import.meta.dirname, '../dist');
const server = createServer(async (req, res) => {
  const file = req.url.split('?')[0];
  const zip = file === '/prism-core-3d.zip';
  if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
  if (file === '/favicon.ico') return res.writeHead(204).end();
  if (!zip && file !== '/' && file !== '/index.html') return res.writeHead(404).end();
  try {
    const body = await readFile(resolve(dist, zip ? 'prism-core-3d.zip' : 'index.html'));
    res.writeHead(200, {
      'Content-Type': zip ? 'application/zip' : 'text/html; charset=utf-8',
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(503).end();
  }
});
server.listen(8797, '127.0.0.1', () => console.log('PRISM CORE 3D on http://127.0.0.1:8797'));
