import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { getAddress, TypedDataEncoder, verifyTypedData } from 'ethers';
import { assertReportId } from '../src/issuance/receipt.ts';
import { decodeCandyRefund } from '../src/passport/refund.ts';

export const domain = { name: 'Spec2Ship Payment Review', version: '1', chainId: 31337 };

const partyFields = {
  context: 'string', taskId: 'string', principal: 'string', network: 'string',
  payer: 'string', operator: 'string',
};
const schemas = {
  Instruction: {
    ...partyFields, recipient: 'string', asset: 'string', amount: 'uint256', deadlineHeight: 'uint64',
  },
  Grant: {
    ...partyFields, recipient: 'string', asset: 'string', limit: 'uint256',
    fromHeight: 'uint64', untilHeight: 'uint64',
  },
  History: {
    ...partyFields, actionId: 'string', instructionHash: 'bytes32', grantHash: 'bytes32',
    partiesRecord: 'string', acceptedAtHeight: 'uint64', acceptanceRecord: 'string',
    grantRecordedHeight: 'uint64', grantStateRecord: 'string', grantActiveAtExecution: 'bool',
    remainingAtExecution: 'uint256', uniqueTaskMatch: 'bool', disputed: 'bool',
  },
};
export const types = Object.fromEntries(Object.entries(schemas).map(([primaryType, fields]) => [
  primaryType, { [primaryType]: Object.entries(fields).map(([name, type]) => ({ name, type })) },
]));

const archive = new URL('../web/resources/release/evidence/refund.json', import.meta.url);
const archivedSha256 = 'd471c388e00191f43d66c0a52f5920dfc6997eb6e30ab655f04276e7198ff7ab';
const optionalReferences = new Set(['acceptanceRecord', 'grantStateRecord', 'partiesRecord']);
const documentKinds = new Set(['instruction', 'grant', 'history']);
const uint256Max = (1n << 256n) - 1n;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validField(type, name, value) {
  switch (type) {
    case 'string':
      return typeof value === 'string' && (optionalReferences.has(name) || value.trim().length > 0);
    case 'uint64':
      return Number.isSafeInteger(value) && value >= 0;
    case 'uint256':
      return typeof value === 'string' && /^(0|[1-9]\d{0,77})$/.test(value) && BigInt(value) <= uint256Max;
    case 'bytes32':
      return typeof value === 'string' && /^0x[\da-fA-F]{64}$/.test(value);
    case 'bool':
      return typeof value === 'boolean';
    default:
      throw Error('Unsupported signed field type: ' + type);
  }
}

function readSigned(name, envelope, trustedAddress) {
  if (envelope === undefined) return null;
  if (!trustedAddress) throw Error('Missing separately trusted signer for ' + name);
  if (!isRecord(envelope) || !isRecord(envelope.message) || typeof envelope.signature !== 'string') {
    throw Error('Malformed signed envelope for ' + name);
  }
  const { message, signature } = envelope;
  const schema = schemas[name];
  if (Object.keys(message).some(key => !Object.hasOwn(schema, key))) {
    throw Error('Unexpected fields in ' + name);
  }
  for (const [key, type] of Object.entries(schema)) {
    if (!validField(type, key, message[key])) throw Error('Invalid ' + name + '.' + key);
  }
  if (!['institution', 'synthetic'].includes(message.context)) throw Error('Unknown evidence context');
  if (verifyTypedData(domain, types[name], message, signature) !== getAddress(trustedAddress)) {
    throw Error(name + ' signature is not from its trusted signer');
  }
  return { message, digest: TypedDataEncoder.hash(domain, types[name], message) };
}

function readMaterials(materials, issuer, witness) {
  if (!isRecord(materials) || Object.keys(materials).some(key => !documentKinds.has(key))) {
    throw Error('Unknown material type');
  }
  const instruction = readSigned('Instruction', materials.instruction, issuer);
  const grant = readSigned('Grant', materials.grant, issuer);
  const history = readSigned('History', materials.history, witness);
  if (history && (!issuer || getAddress(issuer) === getAddress(witness))) {
    throw Error('A distinct trusted history witness is required');
  }
  return { instruction, grant, history };
}

function readSettlement(evidence, expectedSha256) {
  const observedSha256 = createHash('sha256').update(evidence).digest('hex');
  if (observedSha256 !== expectedSha256) throw Error('Evidence differs from the pinned SHA-256');
  const raw = JSON.parse(evidence);
  const action = decodeCandyRefund(raw);
  const height = raw.tx.height;
  if (!Number.isSafeInteger(height) || height <= 0) throw Error('Invalid settlement height');
  return { action, height, network: raw.chainId };
}

function hasConflictingEvidence({ instruction, grant, history }, signed, { action, network }) {
  const first = signed[0]?.message;
  for (const { message } of signed) {
    if (Object.keys(partyFields).some(key => message[key] !== first[key])) return true;
    if (message.network !== network || message.operator !== action.operator || message.payer !== action.payer) {
      return true;
    }
  }
  if (!history) return false;
  const record = history.message;
  return record.disputed || record.actionId !== action.id ||
    Boolean(instruction && record.instructionHash.toLowerCase() !== instruction.digest.toLowerCase()) ||
    Boolean(grant && record.grantHash.toLowerCase() !== grant.digest.toLowerCase());
}

function hasPriorRecord(reference, recordedHeight, settlementHeight) {
  return Boolean(reference?.trim() && recordedHeight > 0 && recordedHeight < settlementHeight);
}

function checkInstruction(instruction, { action, height }) {
  return {
    recipient: instruction.recipient === action.recipient,
    asset: instruction.asset === action.asset,
    amount: instruction.amount === action.amount,
    byDeadline: height <= instruction.deadlineHeight,
  };
}

function checkAuthorization(grant, history, { action, height }) {
  if (grant.untilHeight < grant.fromHeight || BigInt(history.remainingAtExecution) > BigInt(grant.limit)) {
    return 'conflict';
  }
  const inScope = history.grantActiveAtExecution &&
    height >= grant.fromHeight && height <= grant.untilHeight &&
    grant.recipient === action.recipient && grant.asset === action.asset &&
    BigInt(action.amount) <= BigInt(history.remainingAtExecution);
  return inScope ? 'within_observed_grant' : 'outside_observed_grant';
}

function determineDisposition(instructionResult, authorization) {
  if (authorization === 'conflict' || instructionResult === 'conflict') return 'disputed';
  if (authorization === 'outside_observed_grant' || instructionResult === 'deviation') return 'exception';
  if (authorization === 'within_observed_grant' && instructionResult === 'matched') return 'matched_within_grant';
  return 'needs_evidence';
}

function dataContext(signed) {
  if (signed.some(({ message }) => message.context === 'synthetic')) return 'synthetic_materials_on_archived_payment';
  return signed.length ? 'institution_supplied_records' : 'settlement_only';
}

/** Compare one observed payment with the task and grant attested by the two configured signers. */
export function reviewPayment({ evidence, expectedSha256 = archivedSha256, materials = {}, issuer, witness, id = 'payment-review' }) {
  assertReportId(id);
  const settlement = readSettlement(evidence, expectedSha256);
  const { action, network, height } = settlement;
  const records = readMaterials(materials, issuer, witness);
  const { instruction, grant, history } = records;
  const signed = Object.values(records).filter(Boolean);
  const historyRecord = history?.message;
  const conflict = hasConflictingEvidence(records, signed, settlement);
  // Uniqueness is attested against the witness's ledger. This single-file review has no cross-report index.
  const attributed = Boolean(historyRecord && !conflict && historyRecord.uniqueTaskMatch && historyRecord.partiesRecord.trim());
  const accepted = Boolean(attributed && instruction &&
    hasPriorRecord(historyRecord.acceptanceRecord, historyRecord.acceptedAtHeight, height));
  const historicalGrant = Boolean(attributed && grant &&
    hasPriorRecord(historyRecord.grantStateRecord, historyRecord.grantRecordedHeight, height));

  const instructionChecks = accepted ? checkInstruction(instruction.message, settlement) : null;
  let instructionResult = 'unknown';
  let authorization = 'unknown';
  if (conflict) {
    instructionResult = 'conflict';
    authorization = 'conflict';
  } else {
    if (instructionChecks) instructionResult = Object.values(instructionChecks).every(Boolean) ? 'matched' : 'deviation';
    if (historicalGrant) authorization = checkAuthorization(grant.message, historyRecord, settlement);
  }
  const disposition = determineDisposition(instructionResult, authorization);
  let fulfillment = 'pending';
  if (disposition === 'matched_within_grant') fulfillment = 'completed_as_instructed';
  else if (instructionResult === 'deviation') fulfillment = 'observed_deviation';

  const missing = [];
  if (!instruction) missing.push('signed_instruction');
  if (!grant) missing.push('signed_grant');
  if (!attributed) missing.push('independently_archived_task_and_party_attribution');
  if (!accepted) missing.push('prior_acceptance_record');
  if (!historicalGrant) missing.push('historical_grant_state');

  return {
    id, subject: { kind: 'address', value: action.operator }, network, throughHeight: height,
    ruleVersion: 'single-payment/1', dataContext: dataContext(signed), actionId: action.id,
    taskId: signed[0]?.message.taskId ?? null,
    scope: 'One confirmed contract refund; one single-payment task when uniquely attributed.',
    settlement: {
      result: 'settled', payer: action.payer, operator: action.operator, recipient: action.recipient,
      asset: action.asset, amount: action.amount, height,
    },
    expected: instruction?.message ?? null, grant: grant?.message ?? null,
    principalAttribution: attributed ? 'witness_attested' : 'unverified',
    agentAcceptance: accepted ? 'prior_acceptance_attested' : 'unknown',
    instructionChecks, instructionResult, authorization, fulfillment, disposition, missing, creditGrade: null,
    provenance: {
      evidenceSha256: expectedSha256, issuer: issuer ?? null, witness: witness ?? null,
      instructionDigest: instruction?.digest ?? null, grantDigest: grant?.digest ?? null,
      historyDigest: history?.digest ?? null, historyRecord: historyRecord ?? null,
      paymentToTaskMatch: attributed ? 'unique_in_witness_records' : 'unverified',
    },
  };
}

async function main() {
  const names = ['evidence', 'evidence-sha256', 'materials', 'issuer', 'witness', 'id'];
  const options = Object.fromEntries(names.map(name => [name, { type: 'string' }]));
  const { values } = parseArgs({ options: { ...options, help: { type: 'boolean' } } });
  if (values.help) {
    console.log('node scripts/review-payment.mjs [--evidence FILE --evidence-sha256 SHA256] [--materials FILE --issuer 0x… --witness 0x…] [--id REPORT_ID]\nWrites report JSON to stdout. See docs/local-payment-review.md.');
    return;
  }
  const evidence = await readFile(values.evidence ?? archive);
  const materials = values.materials ? JSON.parse(await readFile(values.materials, 'utf8')) : {};
  const result = reviewPayment({
    evidence, expectedSha256: values['evidence-sha256'], materials,
    issuer: values.issuer, witness: values.witness, id: values.id,
  });
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
