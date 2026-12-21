import { parseArgs } from 'node:util';
import { demo, testnet } from '../fixtures/protocol/delegation.ts';
import { buildPassport } from './passport/report.ts';

const usage = 'Usage: node src/cli.ts --dataset testnet|demo (--address ADDRESS | --me-id ID)';

function main() {
  const { values } = parseArgs({
    options: {
      help: { type: 'boolean', short: 'h' },
      dataset: { type: 'string' },
      address: { type: 'string' },
      'me-id': { type: 'string' },
    },
  });
  if (values.help) {
    console.log(usage);
    return;
  }
  if (values.dataset !== 'testnet' && values.dataset !== 'demo') throw new Error(usage);
  if ((values.address === undefined) === (values['me-id'] === undefined)) throw new Error(usage);
  const report = buildPassport(
    values.dataset === 'demo' ? demo : testnet,
    values.address !== undefined
      ? { kind: 'address', value: values.address }
      : { kind: 'me-id', value: values['me-id']! },
  );
  console.log(
    JSON.stringify(report, (_, value) => (typeof value === 'bigint' ? value.toString() : value), 2),
  );
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
