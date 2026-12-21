import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { JsonRpcProvider } from 'ethers';

export async function withLocalNode(run, chainId = 31337, genesisTime) {
  if (![31337, 400].includes(chainId)) throw new Error('Unsupported local chain');
  const child = spawn(
    'anvil',
    [
      '--host',
      '127.0.0.1',
      '--port',
      '0',
      '--chain-id',
      String(chainId),
      '--hardfork',
      'paris',
      ...(genesisTime ? ['--timestamp',String(genesisTime),'--base-fee','1','--gas-price','10'] : []),
      '--mnemonic-random',
      '12',
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  );
  const lines = createInterface({ input: child.stdout });
  const closed = new Promise((resolve) => child.once('close', resolve));
  const stop = () => child.kill('SIGTERM');
  process.once('exit', stop);
  let provider;
  let timer;
  try {
    const port = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Anvil startup timed out')), 10000);
      child.once('error', reject);
      child.once('exit', () => reject(new Error('Anvil exited before readiness')));
      lines.on('line', (line) => {
        const match = line.match(/Listening on 127\.0\.0\.1:(\d+)/);
        if (match) resolve(Number(match[1]));
      });
    });
    clearTimeout(timer);
    provider = new JsonRpcProvider('http://127.0.0.1:' + port, undefined, { cacheTimeout: -1 });
    if ((await provider.getNetwork()).chainId !== BigInt(chainId)) throw new Error('Unexpected local chain ID');
    return await run(provider);
  } finally {
    clearTimeout(timer);
    provider?.destroy();
    lines.close();
    stop();
    await closed;
    process.off('exit', stop);
  }
}
