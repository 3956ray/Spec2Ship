import { getAddress, keccak256, TypedDataEncoder, verifyTypedData, ZeroHash } from 'ethers';
import type { Signer } from 'ethers';

export const FORMAT = 'spec2ship/report-receipt/1';
// This domain is reserved for offline pilot receipts. The observed chain is a signed field.
export const DOMAIN = { name: 'Spec2Ship Local Report Registry', version: '1', chainId: 31337 };
const fields = {
  reportId: 'string', revision: 'uint32', action: 'string', purpose: 'string', issuer: 'address',
  subjectKind: 'string', subject: 'string', network: 'string', throughHeight: 'uint256',
  ruleVersion: 'string', issuedAt: 'uint64', expiresAt: 'uint64', jsonDigest: 'bytes32',
  pdfDigest: 'bytes32', previous: 'bytes32', reason: 'string',
};
const TYPES = { ReportRecord: Object.entries(fields).map(([name, type]) => ({ name, type })) };

export interface ReportMetadata {
  subjectKind: string;
  subject: string;
  network: string;
  throughHeight: number;
  ruleVersion: string;
}
export type Action = 'issue' | 'correct' | 'revoke';
export type Purpose = 'pilot' | 'local-demo';
export interface RecordMessage extends ReportMetadata {
  reportId: string;
  revision: number;
  action: Action;
  purpose: Purpose;
  issuer: string;
  issuedAt: number;
  expiresAt: number;
  jsonDigest: string;
  pdfDigest: string;
  previous: string;
  reason: string;
}
export interface Receipt {
  format: string;
  message: RecordMessage;
  signature: string;
}

export function assertReportId(value: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(value)) throw Error('Invalid report ID');
}

function requiredText(value: unknown, name: string): string {
  if (typeof value !== 'string' || !value.trim()) throw Error('Missing report field: ' + name);
  return value;
}

export function metadata(json: Uint8Array, reportId: string): ReportMetadata {
  const report = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json));
  const { subject, network, throughHeight, ruleVersion } = report;
  for (const embedded of [report.id, report.reportId]) {
    if (embedded !== undefined && embedded !== reportId) throw Error('Embedded report ID differs from its registry ID');
  }
  if (!Number.isSafeInteger(throughHeight) || throughHeight < 0) throw Error('Invalid cutoff height');
  return {
    subjectKind: requiredText(subject?.kind, 'subject.kind'),
    subject: requiredText(subject?.value, 'subject.value'),
    network: requiredText(network, 'network'), throughHeight,
    ruleVersion: requiredText(ruleVersion, 'ruleVersion'),
  };
}

export function receiptDigest(receipt: Receipt) {
  return TypedDataEncoder.hash(DOMAIN, TYPES, receipt.message);
}

export async function sign(message: RecordMessage, signer: Signer): Promise<Receipt> {
  return { format: FORMAT, message, signature: await signer.signTypedData(DOMAIN, TYPES, message) };
}

export function authenticate(receipt: Receipt, trustedIssuer: string) {
  if (receipt.format !== FORMAT) throw Error('Unsupported receipt format');
  const m = receipt.message;
  assertReportId(m.reportId);
  if (!['pilot', 'local-demo'].includes(m.purpose) || !['issue', 'correct', 'revoke'].includes(m.action)) {
    throw Error('Unsupported signed record');
  }
  if (getAddress(m.issuer) !== getAddress(trustedIssuer) ||
      verifyTypedData(DOMAIN, TYPES, m, receipt.signature) !== getAddress(trustedIssuer)) {
    throw Error('Receipt does not match trusted issuer');
  }
  if (!Number.isSafeInteger(m.revision) || m.revision < 1 ||
      !Number.isSafeInteger(m.issuedAt) || m.issuedAt < 0 ||
      !Number.isSafeInteger(m.expiresAt) || m.expiresAt <= m.issuedAt && m.action !== 'revoke') {
    throw Error('Invalid receipt time or revision');
  }
}

export function verifyFiles(receipt: Receipt, json: Uint8Array, pdf?: Uint8Array) {
  if (receipt.message.action === 'revoke') throw Error('Revocation has no report attachment');
  if (keccak256(json) !== receipt.message.jsonDigest ||
      (pdf ? keccak256(pdf) : ZeroHash) !== receipt.message.pdfDigest) {
    throw Error('Report file digest mismatch');
  }
  const attributes = metadata(json, receipt.message.reportId);
  for (const name of Object.keys(attributes) as (keyof ReportMetadata)[]) {
    if (attributes[name] !== receipt.message[name]) throw Error('Signed report scope mismatch');
  }
}
