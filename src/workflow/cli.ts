import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

// This command processes private handoffs locally, including on hosts configured for tracing.
for (const key of ['LANGCHAIN_TRACING', 'LANGCHAIN_TRACING_V2', 'LANGSMITH_TRACING', 'LANGSMITH_TRACING_V2'])
  delete process.env[key];

const usage = `npm run workflow -- start RUN_ID --task TEXT --context PATH [--manifest PATH] [--root DIR]
npm run workflow -- status RUN_ID [--root DIR]
npm run workflow -- submit RUN_ID --response PATH [--root DIR]`;

async function main() {
  const [command, id, ...args] = process.argv.slice(2);
  if (command === '--help' || command === '-h') return console.log(usage);
  if (!id || !['start', 'status', 'submit'].includes(command ?? '')) throw Error(usage);
  const options = { root: { type: 'string' } } as const;
  const defaultRoot = fileURLToPath(new URL('../../tmp/workflows', import.meta.url));
  const { startRun, status, submit } = await import('./store.ts');
  if (command === 'start') {
    const { values } = parseArgs({ args, options: {
      ...options, task: { type: 'string' }, context: { type: 'string' }, manifest: { type: 'string' },
    } });
    if (!values.task || !values.context) throw Error(usage);
    return startRun(values.root ?? defaultRoot, id, values.task, values.context, values.manifest);
  }
  if (command === 'submit') {
    const { values } = parseArgs({ args, options: { ...options, response: { type: 'string' } } });
    if (!values.response) throw Error(usage);
    return submit(values.root ?? defaultRoot, id, JSON.parse(await readFile(values.response, 'utf8')));
  }
  const { values } = parseArgs({ args, options });
  return status(values.root ?? defaultRoot, id);
}

try {
  const result = await main();
  if (result) console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
