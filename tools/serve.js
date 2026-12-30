// serve.js: a tiny local web server, so the page can be opened at http://localhost:8000
// (browsers block the page's modules when index.html is opened straight from a folder).
// Run with:  npm start      Only this computer can reach it (127.0.0.1).

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));   // the project folder
const PORT = Number(process.env.PORT) || 8000;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
};

const server = createServer(async (request, response) => {
  let parts;
  try {
    parts = decodeURIComponent(new URL(request.url, 'http://localhost').pathname).split(/[\\/]+/).filter(Boolean);
  } catch {
    return notFound(response);   // a broken address like "/%E0%A4"
  }
  // Never serve hidden files (.git, .env), anything above this folder (..) or Windows stream names (a:b)
  if (parts.some(p => p.startsWith('.') || p.includes(':'))) return notFound(response);

  let file = join(ROOT, ...parts);
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    response.end(body);
  } catch {
    notFound(response);
  }
});

server.on('error', error => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${PORT} is already in use: the page may already be running in another window. ` +
      'Close that window, or pick another port (PowerShell: $env:PORT=8001; npm start).'
    : `Could not start the server: ${error.message}`);
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Company story is running. Open http://localhost:${PORT} in your browser. Press Ctrl+C to stop.`);
});

function notFound(response) {
  response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  response.end('Not found');
}
