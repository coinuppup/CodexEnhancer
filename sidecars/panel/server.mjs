import manifest from '../../package.json' with { type: 'json' };
import http from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, resolve, sep, basename } from 'node:path';
import { randomBytes } from 'node:crypto';
import { serializePriceRules } from './pricing.mjs';
import { MAX_WALLPAPER_BYTES, WallpaperStore } from './wallpaper-store.mjs';

const panel = new URL('./', import.meta.url);
const reader = new URL('../reader/', import.meta.url);
const assets = new URL('../../assets/', import.meta.url);
const compat = new URL('../../compat/', import.meta.url);
const officeNames = new Set(['xlsx.full.min.js', 'jszip.min.js', 'docx-preview.min.js', 'PptxViewJS.min.js', 'chart.umd.js']);
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
};
const MAX_WALLPAPER_JSON_BYTES = Math.ceil(MAX_WALLPAPER_BYTES * 1.4) + 8192;

export async function authorizeFile(path, roots, granted = new Set()) {
  const actual = await realpath(path);
  const allowed = await Promise.all(roots.map(root => realpath(resolve(root)).catch(() => null)));
  if (!granted.has(actual) && !allowed.some(root => root && (actual === root || actual.startsWith(root.endsWith(sep) ? root : root + sep)))) {
    throw new Error('File outside explicitly allowed roots');
  }
  if (!/\.(pdf|docx|pptx|xlsx|xls|csv|tsv|txt|md|png|jpe?g|webp)$/i.test(actual)) {
    throw new Error('File type not allowed');
  }
  const info = await stat(actual);
  if (!info.isFile() || info.size > 100 * 1024 * 1024) throw new Error('File exceeds 100 MiB limit');
  return actual;
}

async function readBodyBuffer(req, maxBytes) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      const err = new Error('Payload exceeds limit');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks, total);
}

export function createServer(store, { wallpaperStore = null } = {}) {
  const documents = new Map();
  const wallpapers = wallpaperStore || new WallpaperStore();

  const server = http.createServer(async (req, res) => {
    const send = (status, data, type = 'application/json', extra = {}) => {
      res.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' blob: data:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'self' http://127.0.0.1:* http://localhost:* https://chatgpt.com app:; object-src 'none'",
        ...extra,
      });
      res.end(req.method === 'HEAD' ? undefined : (type === 'application/json' ? JSON.stringify(data) : data));
    };

    try {
      const host = `127.0.0.1:${server.address().port}`;
      const url = new URL(req.url, `http://${host}`);
      const viewerNavigation = ['/', '/reader/'].includes(url.pathname) && req.headers['sec-fetch-mode'] === 'navigate';
      if (
        req.headers.host !== host ||
        (!viewerNavigation && ((req.headers.origin && req.headers.origin !== `http://${host}`) || req.headers['sec-fetch-site'] === 'cross-site'))
      ) {
        return send(403, { error: 'Local same-origin access only' });
      }

      // Wallpaper endpoint supports GET, HEAD, POST, DELETE under strict same-origin protection.
      if (url.pathname === '/api/wallpaper') {
        if (req.method === 'GET' || req.method === 'HEAD') {
          const wp = await wallpapers.read();
          if (req.method === 'GET' && url.searchParams.get('meta') === '1') {
            if (!wp) return send(200, { exists: false });
            return send(200, {
              exists: true,
              rev: wp.rev,
              mime: wp.mime,
              bytes: wp.bytes,
              url: `/api/wallpaper?v=${wp.rev}`,
            });
          }
          if (!wp) {
            return req.method === 'HEAD'
              ? send(404, '', 'application/json')
              : send(404, { error: 'No custom wallpaper' });
          }
          const extra = { ETag: `"wp-${wp.rev}"`, 'Content-Length': String(wp.bytes) };
          return req.method === 'HEAD'
            ? send(200, '', wp.mime, extra)
            : send(200, wp.buffer, wp.mime, extra);
        }
        if (req.method === 'POST') {
          if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) {
            return send(403, { error: 'Local same-origin access only' });
          }
          const contentType = String(req.headers['content-type'] || '').toLowerCase();
          try {
            let result;
            if (contentType.startsWith('application/json')) {
              const rawBuf = await readBodyBuffer(req, MAX_WALLPAPER_JSON_BYTES);
              let parsed;
              try { parsed = JSON.parse(rawBuf.toString('utf8')); }
              catch { return send(400, { error: 'Invalid JSON payload' }); }
              const dataStr = parsed?.dataUrl ?? parsed?.dataBase64 ?? parsed?.data;
              if (typeof dataStr !== 'string') return send(400, { error: 'Missing dataUrl' });
              result = await wallpapers.saveFromBase64(dataStr);
            } else if (contentType.startsWith('image/') || contentType.startsWith('application/octet-stream')) {
              const rawBuf = await readBodyBuffer(req, MAX_WALLPAPER_BYTES);
              result = await wallpapers.saveBuffer(rawBuf);
            } else {
              return send(415, { error: 'Unsupported content type' });
            }
            return send(200, { ...result, url: `/api/wallpaper?v=${result.rev}` });
          } catch (err) {
            if (err.statusCode === 413 || /4 MiB/i.test(err.message)) {
              return send(413, { error: err.message });
            }
            return send(400, { error: err.message });
          }
        }
        if (req.method === 'DELETE') {
          if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) {
            return send(403, { error: 'Local same-origin access only' });
          }
          const result = await wallpapers.remove();
          return send(200, result);
        }
        return send(405, { error: 'Method not allowed' });
      }

      if (req.method !== 'GET') return send(405, { error: 'Read-only API' });

      if (url.pathname === '/api/health') {
        return send(200, {
          service: 'codex-enhancer',
          version: 2,
          release: manifest.version,
          build: store.build,
          pid: process.pid,
          scanning: store.scanning,
          cdpPort: store.cdpPort,
          cdp: store.cdpStatus || 'starting',
          mount: store.mountStatus,
        });
      }
      if (url.pathname === '/api/snapshot') {
        return send(200, store.snapshot(url.searchParams.get('session')));
      }
      if (url.pathname === '/api/session') {
        const s = store.detail(url.searchParams.get('id'));
        return send(s ? 200 : 404, s || { error: 'Session not found' });
      }
      if (url.pathname === '/api/request-logs') {
        if (typeof store.requestLogs !== 'function') {
          return send(200, { items: [], total: 0, page: 1, pageSize: 50, totalPages: 1, models: [], roles: [] });
        }
        const data = store.requestLogs({
          scope: url.searchParams.get('scope') || 'all',
          sessionId: url.searchParams.get('sessionId') || url.searchParams.get('conversationId') || null,
          model: url.searchParams.get('model') || '',
          role: url.searchParams.get('role') || 'all',
          page: url.searchParams.has('page') ? Number(url.searchParams.get('page')) : 1,
          pageSize: url.searchParams.has('pageSize') ? Number(url.searchParams.get('pageSize')) : 50,
        });
        return send(200, data);
      }
      if (url.pathname === '/api/live-sessions') {
        const data = typeof store.liveSessions === 'function'
          ? store.liveSessions()
          : { runningCount: 0, updatedAt: new Date().toISOString(), sessions: [] };
        return send(200, data);
      }
      if (url.pathname === '/api/pricing') {
        const data = typeof store.pricing === 'function'
          ? store.pricing()
          : { rules: serializePriceRules(), userRates: {} };
        return send(200, data);
      }
      if (url.pathname.startsWith('/api/document/')) {
        const entry = documents.get(url.pathname.slice('/api/document/'.length));
        if (!entry || entry.expires < Date.now()) return send(404, { error: 'Document authorization expired' });
        // Recheck symlink resolution at use time, not only at grant time.
        if (await realpath(entry.path) !== entry.path) return send(403, { error: 'Document changed' });
        const info = await stat(entry.path);
        if (info.size > 100 * 1024 * 1024) return send(413, { error: 'Document too large' });
        return send(200, await readFile(entry.path), 'application/octet-stream', {
          'X-Document-Name': encodeURIComponent(basename(entry.path)),
        });
      }

      let file;
      if (['/', '/styles.css', '/app.js', '/reader-launcher.js', '/usage-view.js', '/cost-view.js', '/quota-view.js', '/quota.css'].includes(url.pathname)) {
        file = new URL(url.pathname === '/' ? 'index.html' : url.pathname.slice(1), panel);
      }
      if (['/reader/', '/reader/styles.css', '/reader/reader.mjs'].includes(url.pathname)) {
        file = new URL(url.pathname === '/reader/' ? 'index.html' : url.pathname.slice('/reader/'.length), reader);
      }
      if (['/compat/i18n.js', '/compat/theme.js'].includes(url.pathname)) {
        file = new URL(url.pathname.slice('/compat/'.length), compat);
      }
      if (url.pathname === '/vendor/agy/quota-forecast.js' || url.pathname === '/assets/agy/quota-forecast.js') {
        file = new URL('agy/quota-forecast.js', assets);
      }
      if (url.pathname === '/vendor/agy/usage.js' || url.pathname === '/assets/agy/usage.js') {
        file = new URL('agy/usage.js', assets);
      }
      if (url.pathname === '/vendor/agy/cards.css' || url.pathname === '/assets/agy/cards.css') {
        file = new URL('agy/cards.css', assets);
      }
      if (url.pathname.startsWith('/vendor/pdfjs/')) {
        const part = decodeURIComponent(url.pathname.slice('/vendor/pdfjs/'.length));
        if (!part.includes('..') && !part.includes('\\') && /^[\w./-]+$/.test(part)) file = new URL('pdfjs/' + part, assets);
      }
      if (url.pathname.startsWith('/vendor/office/')) {
        const name = url.pathname.slice('/vendor/office/'.length);
        if (officeNames.has(name)) file = new URL(name, assets);
      }
      if (file) {
        try {
          return send(200, await readFile(file), mime[extname(file.pathname)] || 'application/octet-stream');
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
      send(404, { error: 'Not found' });
    } catch (error) {
      send(500, { error: error.message });
    }
  });

  server.grantDocument = async (path, roots, granted) => {
    const actual = await authorizeFile(path, roots, granted);
    for (const [key, value] of documents) if (value.expires < Date.now()) documents.delete(key);
    if (documents.size >= 100) documents.delete(documents.keys().next().value);
    const token = randomBytes(24).toString('hex');
    documents.set(token, { path: actual, expires: Date.now() + 30 * 60000 });
    return `http://127.0.0.1:${server.address().port}/reader/#document=${token}`;
  };

  return server;
}
