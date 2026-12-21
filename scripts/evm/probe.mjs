import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { AbiCoder, ContractFactory, id } from 'ethers';
import { passportSubjectKey, reportDigest } from '../../src/evm/commitment.ts';
import { compileContracts } from './compile.mjs';

async function readRpc(url, method, params = []) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('RPC HTTP ' + response.status);
  const body = await response.json();
  if (body.error) throw new Error(method + ': ' + body.error.message);
  return body.result;
}

export async function probeTestnet(file, artifact) {
  const url = process.env.ME_EVM_RPC_URL ?? 'http://118.175.0.249:8545';
  assert.equal(BigInt(await readRpc(url, 'eth_chainId')), 400n, 'Expected Meta Earth beta testnet');
  const height = await readRpc(url, 'eth_blockNumber');
  let subject = id('compatibility-probe');
  let digest = id('Spec2Ship public read-only compatibility probe v1');
  if (file) {
    const bytes = await readFile(file);
    const report = JSON.parse(bytes.toString('utf8'));
    assert.ok(['address', 'me-id'].includes(report.subject.kind), 'Unknown passport kind');
    subject = passportSubjectKey(report.network, report.subject);
    digest = reportDigest(bytes);
  }
  const factory = new ContractFactory(artifact.abi, artifact.bytecode);
  const { data } = await factory.getDeployTransaction(subject, digest);
  const result = await readRpc(url, 'eth_call', [{ data, gas: '0x4c4b40' }, height]);
  const [chain, version, stored] = AbiCoder.defaultAbiCoder().decode(
    ['uint256', 'uint256', 'bytes32'],
    result,
  );
  assert.equal(chain, 400n);
  assert.equal(version, 1n);
  assert.equal(stored, digest);
  return {
    network: 'Meta Earth beta',
    chainId: Number(chain),
    block: Number(BigInt(height)),
    method: 'eth_call',
    subjectKey: subject,
    simulatedVersion: Number(version),
    matchedDigest: stored,
    broadcast: false,
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log(
    JSON.stringify(await probeTestnet(process.argv[2], compileContracts().RegistryProbe), null, 2),
  );
}
