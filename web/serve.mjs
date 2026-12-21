#!/usr/bin/env node
/**
 * Loopback customer workbench with opt-in, read-only institutional services.
 * Usage: node web/serve.mjs [port]
 */
import {feedRoute} from './feed-api.mjs';
import {assessmentRoutes} from './assessment-api.mjs';
const readAssessments=assessmentRoutes().status;
const readFeed=feedRoute();
import {registryRoute} from './registry-api.mjs';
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

import {examples} from './examples.mjs';
const exampleRoute=examples();
const subjectApi = createSubjectHandler();
import { createPreview } from './delivery-api.mjs';
import {createProtocolHandler} from './protocol-api.mjs';
const preview = createPreview();
const protocolApi=createProtocolHandler({remember:preview.remember});
const activityApi = createActivityHandler({remember:preview.remember});
let commerce
if(process.env.SPEC2SHIP_COMMERCE==='1'){
  const {commerceApi,startWorker}=await import('./commerce-api.mjs')
  const {connect}=await import('../src/commerce/db.mjs')
  const {merchant}=await import('../scripts/commerce/local.mjs')
  const {testRail}=await import('../src/commerce/x402.mjs')
  const ctx={store:connect(),merchant:await merchant(),rail:testRail(),origin:'http://127.0.0.1:'+port}
  await ctx.store.pool.query('SELECT 1 FROM report_versions, report_searches, report_issues LIMIT 0')
  commerce=commerceApi(ctx)
  startWorker(ctx)
}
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
    if(urlPath==='/api/assessments')return await readAssessments(req,res);
    if(urlPath==='/api/feed') return await readFeed(req,res)
    if(urlPath==='/api/registry') return await registryRoute(req,res)
    if(urlPath.startsWith('/api/commerce')||urlPath.startsWith('/v2/status/')){
      if(commerce) return await commerce(req,res)
      res.writeHead(503,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify({error:'请先启动机构采购服务'}))
      return
    }
    if (await exampleRoute(req,res,urlPath)) return;
    if (commerce && ['/api/identity','/api/protocol','/api/preview','/api/activity','/api/subject'].includes(urlPath)) {
      res.writeHead(403,{'Content-Type':'application/json'});
      res.end(JSON.stringify({error:'Use the authenticated institutional search on this port.'}));
      return;
    }
    if (await handleReportStatus(req, res)) return;
    if (urlPath === '/api/protocol' || urlPath === '/api/identity') {
      await protocolApi(req,res);
      return;
    }
    if (urlPath === '/api/subject') {
      await subjectApi(req, res);
      return;
    }
    if (urlPath === '/api/preview') {
      await preview.handle(req,res);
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
    const location = query ? '/customer.html' + query : '/home.html';
    res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
    res.end();
    return;
  }
  const example=process.env.SPEC2SHIP_EXAMPLE;
  if(/^tmp\/agent-[a-zA-Z0-9]{6}$/.test(example)&&['/example/指定地址风险护照.html','/example/指定地址风险护照.pdf'].includes(urlPath)){
    const bytes=await readFile(resolve(example,'example','客户交付',urlPath.split('/').at(-1)));
    res.writeHead(200,{'content-type':MIME[extname(urlPath)],'cache-control':'no-store','x-content-type-options':'nosniff'});
    res.end(req.method==='HEAD'?undefined:bytes);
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
  if(!commerce)console.log(`地址行为评估 http://127.0.0.1:${port}/activity.html`);
  console.log(`Spec2Ship Risk Passport Web ready at http://127.0.0.1:${port}/`);
});
