import { ZeroHash } from 'ethers';
import { authenticate, receiptDigest, verifyFiles } from './receipt.ts';
import type { Receipt } from './receipt.ts';

export function validateNext(previous: Receipt | undefined, next: Receipt) {
  const m = next.message;
  if (!previous) {
    if (m.action !== 'issue' || m.previous !== ZeroHash || m.revision !== 1) throw Error('Invalid first receipt');
    return;
  }
  const before = previous.message;
  if (before.action === 'revoke' || m.action === 'issue' || !m.reason.trim() ||
      m.previous !== receiptDigest(previous) || m.revision !== before.revision + 1 ||
      m.issuedAt < before.issuedAt || m.purpose !== before.purpose || m.reportId !== before.reportId ||
      m.subjectKind !== before.subjectKind || m.subject !== before.subject || m.network !== before.network) {
    throw Error('Inconsistent report history or subject');
  }
}

type State = 'active' | 'expired' | 'superseded' | 'revoked' | 'unverified';
interface SnapshotAssessment {
  snapshotStatus: State;
  latestRevision?: number;
  lastRecordAt?: number;
  reason?: string;
  detail?: string;
}

export function authenticateHistory(records: readonly Receipt[], trustedIssuer: string) {
  for (const [index, entry] of records.entries()) {
    authenticate(entry, trustedIssuer);
    validateNext(records[index - 1], entry);
  }
}

export function assessHistory(receipt: Receipt, records: readonly Receipt[], trustedIssuer: string, asOf: number): SnapshotAssessment {
  try {
    authenticateHistory(records, trustedIssuer);
    const current = receipt.message;
    const registered = records[current.revision - 1];
    if (!registered || receiptDigest(registered) !== receiptDigest(receipt)) throw Error('Version absent from registry');
    const latest = records.at(-1)!.message;
    if (!Number.isSafeInteger(asOf) || latest.issuedAt > asOf) throw Error('Invalid verification time or future registry record');
    const snapshotStatus = latest.action === 'revoke' ? 'revoked' : latest.revision !== current.revision ? 'superseded' :
      current.expiresAt <= asOf ? 'expired' : 'active';
    return { snapshotStatus, latestRevision: latest.revision, lastRecordAt: latest.issuedAt, reason: latest.reason };
  } catch (error) {
    return { snapshotStatus: 'unverified', detail: error instanceof Error ? error.message : 'Registry unavailable' };
  }
}

/** Validates supplied bytes. A portable history may omit later records, so its status is a snapshot. */
export function verifyPortableReport(receipt: Receipt, json: Uint8Array, pdf: Uint8Array | undefined, trustedIssuer: string,
  records?: readonly Receipt[], asOf = Math.floor(Date.now() / 1000)) {
  authenticate(receipt, trustedIssuer);
  verifyFiles(receipt, json, pdf);
  const m = receipt.message;
  const assessment: SnapshotAssessment = records
    ? assessHistory(receipt, records, trustedIssuer, asOf)
    : { snapshotStatus: 'unverified', detail: 'No registry history supplied' };
  return {
    signatureValid: true, reportId: m.reportId, revision: m.revision, issuer: m.issuer,
    purpose: m.purpose, asOf, expiresAt: m.expiresAt, receiptDigest: receiptDigest(receipt),
    status: 'unverified' as const, ...assessment,
  };
}
