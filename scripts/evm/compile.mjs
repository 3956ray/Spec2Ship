import { readFileSync } from 'node:fs';
import solc from 'solc';

const paths = [
  'contracts/PassportRegistry.sol',
  'tests/evm/DemoPayment.sol',
  'tests/evm/RegistryProbe.sol',
  'tests/evm/VoluntaryLink.sol',
];
const sources = Object.fromEntries(
  paths.map((path) => [
    path,
    { content: readFileSync(new URL('../../' + path, import.meta.url), 'utf8') },
  ]),
);

export function compileContracts() {
  const input = {
    language: 'Solidity',
    sources,
    settings: {
      evmVersion: 'paris',
      optimizer: { enabled: true, runs: 200 },
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } },
    },
  };
  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  const errors = output.errors?.filter((item) => item.severity === 'error') ?? [];
  if (errors.length) throw new Error(errors.map((item) => item.formattedMessage).join('\n'));
  return Object.fromEntries(
    Object.values(output.contracts).flatMap((file) =>
      Object.entries(file).map(([name, item]) => [
        name,
        { abi: item.abi, bytecode: '0x' + item.evm.bytecode.object },
      ]),
    ),
  );
}
