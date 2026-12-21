import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { Wallet } from 'ethers';
import { publish, verifyBundle } from '../src/issuance/registry.ts';
import type { Action } from '../src/issuance/receipt.ts';

const help = `Spec2Ship · offline report issuance
  demo    --registry DIR --id ID --report FILE [--pdf FILE] [--expires-at ISO]
  issue   --registry DIR --id ID --report FILE [--pdf FILE] [--expires-at ISO]
  correct --registry DIR --id ID --report FILE [--pdf FILE] --expected N --reason TEXT [--expires-at ISO]
  revoke  --registry DIR --id ID --expected N --reason TEXT
  verify  --bundle DIR --issuer ADDRESS [--registry TRUSTED_LOCAL_DIR]

demo signs once in memory. For issue/correct/revoke inject SPEC2SHIP_PILOT_SIGNING_KEY
via your protected local environment. No chain transaction is sent.
Without the separately trusted local registry verify checks file integrity and reports unverified status.
Exit codes: 0 verified active/published, 2 authentic but status unavailable or inactive, 1 invalid/error.`;

async function run() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help' || command === 'help') {
    console.log(help);
    return;
  }
  const allowed = {
    verify: ['bundle', 'issuer', 'registry'],
    issue: ['registry', 'id', 'report', 'pdf', 'expires-at'],
    demo: ['registry', 'id', 'report', 'pdf', 'expires-at'],
    correct: ['registry', 'id', 'report', 'pdf', 'expires-at', 'expected', 'reason'],
    revoke: ['registry', 'id', 'expected', 'reason'],
  } as const;
  if (!Object.hasOwn(allowed, command)) throw Error('Unknown command. Use --help');
  const options = Object.fromEntries(allowed[command as keyof typeof allowed].map(name => [name, { type: 'string' as const }]));
  const { values } = parseArgs({ args, options });
  const get = (key: string) => {
    const value = values[key];
    if (!value) throw Error('Missing --' + key);
    return value;
  };
  if (command === 'verify') {
    const result = await verifyBundle(get('bundle'), get('issuer'), values.registry);
    console.log(JSON.stringify(result, null, 2));
    if (result.status !== 'active') process.exitCode = 2;
    return;
  }
  const isDemo = command === 'demo';
  const action: Action = isDemo ? 'issue' : command as Action;
  const expectedRevision = action === 'issue' ? 0 : Number(get('expected'));
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw Error('Expected revision must be a nonnegative integer');
  const localKey = isDemo ? undefined : process.env.SPEC2SHIP_PILOT_SIGNING_KEY;
  if (!isDemo && !localKey) throw Error('Inject the pilot signer using SPEC2SHIP_PILOT_SIGNING_KEY');
  // Avoid including a rejected key in any wallet-library diagnostic.
  if (localKey && !/^0x[0-9a-fA-F]{64}$/.test(localKey)) throw Error('Invalid pilot signing key');
  let signer;
  try { signer = isDemo ? Wallet.createRandom() : new Wallet(localKey!); }
  catch { throw Error('Invalid pilot signing key'); }
  const published = await publish({
    registry: get('registry'), reportId: get('id'), action, signer, expectedRevision,
    purpose: isDemo ? 'local-demo' : 'pilot', reason: action === 'issue' ? '' : get('reason'),
    ...(action === 'revoke' ? {} : { report: await readFile(get('report')) }),
    ...(values.pdf ? { pdf: await readFile(values.pdf) } : {}),
    ...(values['expires-at'] ? { expiresAt: Math.floor(Date.parse(values['expires-at']) / 1000) } : {}),
  });
  console.log(JSON.stringify(published, null, 2));
}

run().catch(error => {
  console.error(JSON.stringify({ error: error instanceof Error ? error.message : 'Verification or publication failed' }));
  process.exitCode = 1;
});
