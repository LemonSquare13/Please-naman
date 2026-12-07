/* ============================================
   LOCAL CHESS ARENA — server.js (v51)
   Phase 2 changes:
     - Expanded MIME types (.json, .svg, .woff2, .ico, .png, .jpg, .webmanifest)
     - Startup warnings if admin/admin is still active
     - Cleaner console output with version + local addresses
   ============================================ */

const http = require('http');
const fs   = require('fs');
const path = require('path');
const os   = require('os');

const { setupWebSocket } = require('./ws-server.js');
const { handleMessage }  = require('./game-logic.js');
const Auth               = require('./auth.js');

const VERSION    = '51.0.0';
const PORT       = parseInt(process.env.PORT, 10) || 3000;
const HOST       = '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html':        'text/html; charset=utf-8',
  '.htm':         'text/html; charset=utf-8',
  '.css':         'text/css; charset=utf-8',
  '.js':          'text/javascript; charset=utf-8',
  '.mjs':         'text/javascript; charset=utf-8',
  '.json':        'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg':         'image/svg+xml',
  '.png':         'image/png',
  '.jpg':         'image/jpeg',
  '.jpeg':        'image/jpeg',
  '.gif':         'image/gif',
  '.ico':         'image/x-icon',
  '.woff':        'font/woff',
  '.woff2':       'font/woff2',
  '.ttf':         'font/ttf',
  '.txt':         'text/plain; charset=utf-8',
  '.map':         'application/json; charset=utf-8'
};

/**
 * Send a static file from `public/`. Blocks path traversal with
 * `startsWith(PUBLIC_DIR)`.
 * @param {http.ServerResponse} res
 * @param {string} filePath
 */
function sendFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const cacheHeader = 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0';
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': cacheHeader
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const urlPath = req.url.split('?')[0];
  const filePath = path.join(PUBLIC_DIR, urlPath === '/' ? '/index.html' : urlPath);

  // Block path traversal (e.g. /../users.json)
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }

  sendFile(res, filePath);
});

// Attach WebSocket upgrade handler → routes to game logic
setupWebSocket(server, handleMessage);

server.listen(PORT, HOST, () => {
  const lines = [];
  lines.push('==========================================');
  lines.push('  LOCAL CHESS ARENA — v' + VERSION);
  lines.push('==========================================');
  lines.push('  Port: ' + PORT);
  lines.push('  Local: http://127.0.0.1:' + PORT);

  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        lines.push('  LAN:   http://' + net.address + ':' + PORT);
      }
    }
  }
  lines.push('==========================================');

  console.log(lines.join('\n'));

  // ---- First-boot / weak-credentials warnings ----
  const admin = Auth.getUser(Auth.getAdminKey());
  if (admin && admin.password === 'admin') {
    console.warn('⚠️  WARNING: admin password is still "admin".');
    console.warn('   Log in → profile chip → Settings, and set a new password.');
  }
  if (admin && admin.masterKey === 'admin') {
    console.warn('⚠️  WARNING: admin master key is still "admin".');
    console.warn('   Log in → Settings → Admin Master Settings, and set a new master key.');
  }
  if (admin && admin.password === 'admin' && admin.masterKey === 'admin') {
    console.warn('   (Change both before exposing this server on a shared network.)');
    console.warn('==========================================');
  }
});