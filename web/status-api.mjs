import { resolve } from 'node:path';
import { getAddress } from 'ethers';
import { assertReportId } from '../src/issuance/receipt.ts';
import { verifyBundle } from '../src/issuance/registry.ts';

const endpoint = '/api/report-status';

/** Read status only from the authority configured by the local operator. */
export async function handleReportStatus(request, response, env = process.env) {
  const target = request.url || '/';
  if (target.split('?')[0] !== endpoint) return false;
  const url = new URL(target, 'http://localhost');
  function send(code, body) {
    response.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', ...(code === 405 ? { Allow: 'GET' } : {}) });
    response.end(JSON.stringify(body));
    return true;
  }
  if (request.method !== 'GET') return send(405, { status: 'unverified', error: 'method_not_allowed' });
  const reportId = url.searchParams.get('id') || '';
  const rawRevision = url.searchParams.get('revision') || '';
  const revision = Number(rawRevision);
  try {
    assertReportId(reportId);
    if ([...url.searchParams.keys()].length !== 2 || !/^[1-9][0-9]*$/.test(rawRevision) ||
        !Number.isSafeInteger(revision) || revision > 0xffffffff) throw Error('Invalid query');
  } catch {
    return send(400, { status: 'unverified', error: 'invalid_report_or_revision' });
  }
  const identity = { reportId, revision };
  const location = env.SPEC2SHIP_STATUS_REGISTRY;
  const trustedIssuer = env.SPEC2SHIP_TRUSTED_ISSUER;
  if (!location && !trustedIssuer) {
    return send(200, { ...identity, authority: 'unconfigured', status: 'unverified' });
  }
  let issuer;
  try {
    if (!location || !trustedIssuer) throw Error('Incomplete configuration');
    issuer = getAddress(trustedIssuer);
  } catch {
    return send(503, { ...identity, authority: 'unavailable', status: 'unverified', error: 'invalid_configuration' });
  }
  try {
    const verified = await verifyBundle(resolve(location, reportId, rawRevision), issuer, location);
    if (verified.reportId !== reportId || verified.revision !== revision || verified.status === 'unverified') {
      return send(503, { ...identity, authority: 'configured-local', status: 'unverified', error: 'unverified_history' });
    }
    return send(200, { ...identity, authority: 'configured-local', issuer, receiptDigest: verified.receiptDigest,
      asOf: verified.asOf, status: verified.status, latestRevision: verified.latestRevision });
  } catch (error) {
    return send(error?.code === 'ENOENT' ? 404 : 503,
      { ...identity, authority: 'configured-local', status: 'unverified', error: 'no_verified_record' });
  }
}
