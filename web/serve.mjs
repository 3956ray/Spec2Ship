#!/usr/bin/env node
/**
 * Loopback customer workbench with opt-in, read-only institutional services.
 * Usage: node web/serve.mjs [port]
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, sep, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSubjectHandler } from './subject-api.mjs';
import { createActivityHandler } from './activity-api.mjs';
import { handleReportStatus } from './status-api.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

const subjectApi = createSubjectHandler();
const activityApi = createActivityHandler();
const server = createServer(async (req, res) => {
  let urlPath;
  try {
    const host = new URL('http://' + (req.headers.host || '')).hostname;
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(host)) {
      res.writeHead(403);
      res.end();
      return;
    }
    urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (await handleReportStatus(req, res)) return;
    if (urlPath === '/api/subject') {
      await subjectApi(req, res);
      return;
    }
    if (urlPath === '/api/activity') {
      await activityApi(req, res);
      return;
    }
  } catch {
    if (!res.headersSent) res.writeHead(400);
    res.end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }
  if (urlPath === '/') {
    const query = new URL(req.url, 'http://localhost').search;
    const location = query ? '/customer.html' + query : '/client/' + encodeURIComponent('指定地址风险护照.html');
    res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
    res.end();
    return;
  }
  const rel = urlPath.replace(/^\/+/, '');
  const fullPath = resolve(root, rel);

  if (!fullPath.startsWith(root + sep) || !Object.hasOwn(MIME, extname(fullPath))) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  try {
    const st = await stat(fullPath);
    if (!st.isFile()) throw new Error('Not a file');
    const body = req.method === 'HEAD' ? undefined : await readFile(fullPath);
    const contentType = MIME[extname(fullPath)];
    res.writeHead(200, { 'Content-Type': contentType, 'Content-Length': st.size,
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Spec2Ship Risk Passport Web ready at http://127.0.0.1:${port}/`);
});
