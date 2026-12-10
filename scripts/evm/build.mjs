import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { compileContracts } from './compile.mjs';

const directory = resolve('tmp/evm-build');
await mkdir(directory, { recursive: true });
const artifact = compileContracts().PassportRegistry;
await writeFile(
  resolve(directory, 'PassportRegistry.json'),
  JSON.stringify(
    {
      contractName: 'PassportRegistry',
      compiler: '0.8.30',
      evmVersion: 'paris',
      ...artifact,
    },
    null,
    2,
  ) + '\n',
);
console.log(resolve(directory, 'PassportRegistry.json'));
