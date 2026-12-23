// annot's management page: a local site listing every page with marks, and each mark's note, thread,
// images, elements and anchor, with open, delete and clear. `annot web` runs it on 127.0.0.1 only.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as store from './store.js';

const PAGE = path.join(import.meta.dirname, '..', 'web', 'index.html');

const send = (res, status, body, type = 'text/plain; charset=utf-8') => {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(body);
};

// shortcut: macOS only, like `./install.sh web`; add xdg-open if annot runs on Linux.
const openFile = (url) => new Promise((resolve, reject) => execFile('/usr/bin/open', [url], (e) => (e ? reject(e) : resolve())));

async function handle(req, res, open) {
  // Only by a local name, which refuses DNS rebinding. Changes also need the x-annot header, which
  // another site can't send without a CORS preflight, and this server never answers one.
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) return send(res, 403, 'forbidden');
  const { pathname } = new URL(req.url, 'http://localhost');
  if (req.method === 'GET') {
    if (pathname === '/') return send(res, 200, fs.readFileSync(PAGE), 'text/html; charset=utf-8');
    if (pathname === '/api/marks') return send(res, 200, JSON.stringify({ root: store.root(), marks: store.all() }), 'application/json');
    const shot = pathname.match(/^\/shot\/([^/]+)\/([a-z0-9]+(?:-zoom)?\.png)$/);
    if (shot && store.hosts().includes(decodeURIComponent(shot[1]))) {
      return send(res, 200, fs.readFileSync(path.join(store.root(), decodeURIComponent(shot[1]), shot[2])), 'image/png');
    }
  }
  if (req.method === 'POST' && req.headers['x-annot'] === '1') {
    let body = '';
    for await (const chunk of req) if ((body += chunk).length > 1e5) return send(res, 413, 'too large');
    const { url, id } = JSON.parse(body || '{}');
    if (pathname === '/api/delete') return send(res, 200, JSON.stringify((store.remove(url, id), {})), 'application/json');
    // A browser won't follow a file:// link from an http page, so local files open from here. Only pages that have marks.
    if (pathname === '/api/open' && url?.startsWith('file:') && store.all().some((m) => m.url === url)) {
      if (!fs.existsSync(fileURLToPath(url))) return send(res, 404, 'not found');
      await open(url);
      return send(res, 200, '{}', 'application/json');
    }
    if (pathname === '/api/clear') return send(res, 200, JSON.stringify({ cleared: store.clear(url) }), 'application/json');
  }
  send(res, 404, 'not found');
}

export function serve(port, log = true, open = openFile) {
  return http
    .createServer((req, res) => handle(req, res, open).catch((e) => send(res, e.code === 'ENOENT' ? 404 : 400, e.message)))
    .listen(port, '127.0.0.1', function () { if (log) console.log(`annot: http://localhost:${this.address().port}`); });
}
