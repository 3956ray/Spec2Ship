import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getAddress, keccak256, ZeroHash } from 'ethers';
import type { Signer } from 'ethers';
import { assertReportId, authenticate, metadata, receiptDigest, sign, verifyFiles } from './receipt.ts';
import type { Action, Purpose, Receipt, RecordMessage, ReportMetadata } from './receipt.ts';
import { assessHistory, authenticateHistory, validateNext } from './portable.ts';

const nowSeconds = () => Math.floor(Date.now() / 1000);
const errorCode = (error: unknown) => (error as NodeJS.ErrnoException).code;

async function checkDirectory(path: string) {
  if (!(await lstat(path)).isDirectory()) throw Error('Expected registry directory');
}
async function readReceipt(path: string): Promise<Receipt> {
  return JSON.parse(await readFile(join(path, 'receipt.json'), 'utf8'));
}
async function optionalPdf(directory: string) {
  try { return await readFile(join(directory, 'report.pdf')); }
  catch (error) {
    if (errorCode(error) === 'ENOENT') return undefined;
    throw error;
  }
}

async function readHistory(registry: string, reportId: string) {
  assertReportId(reportId);
  const directory = join(registry, reportId);
  await checkDirectory(directory);
  const names = (await readdir(directory)).filter(name => !name.startsWith('.stage-'));
  const records: Receipt[] = [];
  for (let revision = 1; revision <= names.length; revision++) {
    const path = join(directory, String(revision));
    await checkDirectory(path);
    const receipt = await readReceipt(path);
    if (receipt.message.reportId !== reportId || receipt.message.revision !== revision) {
      throw Error('Registry record differs from its location');
    }
    records.push(receipt);
  }
  return records;
}

interface PublishRequest {
  registry: string;
  reportId: string;
  signer: Signer;
  action: Action;
  expectedRevision: number;
  purpose: Purpose;
  reason: string;
  expiresAt?: number;
  report?: Uint8Array;
  pdf?: Uint8Array;
}
export async function publish(request: PublishRequest) {
  const { registry, reportId, signer, action, expectedRevision, purpose, reason, report, pdf } = request;
  assertReportId(reportId);
  await mkdir(registry, { recursive: true });
  const family = join(registry, reportId);
  await mkdir(family, { recursive: true });
  const issuer = getAddress(await signer.getAddress());
  const records = await readHistory(registry, reportId);
  authenticateHistory(records, issuer);
  if (records.length !== expectedRevision) throw Error('Expected revision differs from current registry');
  const previous = records.at(-1);
  const issuedAt = nowSeconds();
  let scope: ReportMetadata;
  let expiresAt: number;
  if (action === 'revoke') {
    if (!previous || report || pdf) throw Error('Revocation requires a prior report and no attachments');
    const { subject, subjectKind, network, throughHeight, ruleVersion } = previous.message;
    scope = { subject, subjectKind, network, throughHeight, ruleVersion };
    expiresAt = 0;
  } else {
    if (!report) throw Error('Expected report.json');
    if (pdf && Buffer.from(pdf.subarray(0, 5)).toString() !== '%PDF-') throw Error('Invalid PDF attachment');
    scope = metadata(report, reportId);
    expiresAt = request.expiresAt ?? issuedAt + 30 * 24 * 60 * 60;
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= issuedAt) throw Error('Expiry must be in the future');
  }
  const message: RecordMessage = {
    ...scope, reportId, revision: expectedRevision + 1, action, purpose, issuer,
    issuedAt, expiresAt, reason, jsonDigest: report ? keccak256(report) : ZeroHash,
    pdfDigest: pdf ? keccak256(pdf) : ZeroHash, previous: previous ? receiptDigest(previous) : ZeroHash,
  };
  const receipt = await sign(message, signer);
  authenticate(receipt, issuer);
  validateNext(previous, receipt);
  const directory = join(family, String(message.revision));
  const staging = await mkdtemp(join(family, '.stage-'));
  try {
    if (report) await writeFile(join(staging, 'report.json'), report);
    if (pdf) await writeFile(join(staging, 'report.pdf'), pdf);
    await writeFile(join(staging, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
    // The published directory is always non-empty; a competing rename cannot replace it.
    await rename(staging, directory);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return { reportId, revision: message.revision, issuer, directory,
    status: action === 'revoke' ? 'revoked' : 'active', purpose };
}

export async function verifyBundle(bundle: string, issuer: string, registry?: string, asOf = nowSeconds()) {
  const receipt = await readReceipt(bundle);
  authenticate(receipt, issuer);
  const m = receipt.message;
  verifyFiles(receipt, await readFile(join(bundle, 'report.json')), await optionalPdf(bundle));
  const result = { signatureValid: true, reportId: m.reportId, revision: m.revision, issuer: m.issuer,
    purpose: m.purpose, asOf, expiresAt: m.expiresAt, receiptDigest: receiptDigest(receipt) };
  if (!registry) return { ...result, status: 'unverified', detail: 'No authoritative registry supplied' };
  try {
    const records = await readHistory(registry, m.reportId);
    const { snapshotStatus: status, ...information } = assessHistory(receipt, records, issuer, asOf);
    return { ...result, status, ...information };
  } catch (error) {
    return { ...result, status: 'unverified', detail: error instanceof Error ? error.message : 'Registry unavailable' };
  }
}
