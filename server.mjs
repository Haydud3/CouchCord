import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, 'src-inject', 'dist');
const iconsDir = path.join(__dirname, 'src-tauri', 'icons');
const PORT = Number(process.env.PORT) || 3000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml'
};

function sendFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const rawUrl = (req.url || '/').split('?')[0];
  let cleanPath = '/';
  try {
    cleanPath = decodeURIComponent(rawUrl);
  } catch {
    cleanPath = '/';
  }

  if (cleanPath.startsWith('/icons/')) {
    const iconRel = path.normalize(cleanPath.slice('/icons/'.length)).replace(/^(\.\.(\/|\\|$))+/, '');
    const iconPath = path.join(iconsDir, iconRel);
    if (iconPath.startsWith(iconsDir) && fs.existsSync(iconPath) && fs.statSync(iconPath).isFile()) {
      sendFile(res, iconPath);
      return;
    }
  }

  const relPath = cleanPath === '/' ? 'index.html' : path.normalize(cleanPath.replace(/^\/+/, '')).replace(/^(\.\.(\/|\\|$))+/, '');
  const distPath = path.join(distDir, relPath);
  if (distPath.startsWith(distDir) && fs.existsSync(distPath) && fs.statSync(distPath).isFile()) {
    sendFile(res, distPath);
    return;
  }

  sendFile(res, path.join(distDir, 'index.html'));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`CouchCord listening on http://0.0.0.0:${PORT}`);
});
