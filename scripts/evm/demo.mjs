import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { ContractFactory, parseEther } from 'ethers';
import { compileContracts } from './compile.mjs';
import { withLocalNode } from './local-node.mjs';
import { decodeDemoPayment } from '../../src/evm/demo-payment.ts';
import { buildPassport } from '../../src/passport/report.ts';
import { passportSubjectKey, reportDigest } from '../../src/evm/commitment.ts';
import { probeTestnet } from './probe.mjs';
import { renderResult } from './render.mjs';

const json = (value) =>
  JSON.stringify(value, (_, item) => (typeof item === 'bigint' ? item.toString() : item), 2) + '\n';
const artifacts = compileContracts();
const base = resolve('.agents/skills/verify-spec2ship/evidence');
await mkdir(base, { recursive: true });
const directory = await mkdtemp(join(base, 'evm-'));
const save = (file, data) => writeFile(join(directory, file), json(data));

await withLocalNode(async (provider) => {
  const [a, b, c] = await Promise.all([0, 1, 2].map((i) => provider.getSigner(i)));
  const registry = await new ContractFactory(
    artifacts.PassportRegistry.abi,
    artifacts.PassportRegistry.bytecode,
    a,
  ).deploy();
  await registry.waitForDeployment();
  assert.equal(await registry.issuer(), a.address);
  const registryAddress = await registry.getAddress();
  const bindingHeight = (await registry.deploymentTransaction().wait()).blockNumber;
  const meId = 'local-demo-id-b';
  const snapshot = {
    label: 'local-evm-with-simulated-binding',
    network: 'eip155:31337',
    throughHeight: bindingHeight,
    addresses: [b.address],
    identities: [meId],
    executions: [],
    bindings: [
      { address: b.address, identity: meId, fromHeight: bindingHeight, source: 'fixture:binding-b' },
    ],
  };
  const subject = { kind: 'address', value: b.address };
  const subjectKey = passportSubjectKey(snapshot.network, subject);

  async function publish(report, expectedVersion, filename) {
    const subjectKey = passportSubjectKey(report.network, report.subject);
    const version = expectedVersion + 1;
    await save(filename, report);
    const digest = reportDigest(await readFile(join(directory, filename)));
    const receipt = await (await registry.publish(subjectKey, expectedVersion, digest)).wait();
    const current = await registry.latest(subjectKey);
    assert.equal(current.version, BigInt(version));
    assert.equal(current.digest, digest);
    const [event] = await registry.queryFilter(
      registry.filters.Published(subjectKey, version),
      receipt.blockNumber,
      receipt.blockNumber,
    );
    assert.equal(event.transactionHash, receipt.hash);
    assert.equal(event.args.digest, digest);
    return { version, digest, filename, block: receipt.blockNumber, transaction: receipt.hash };
  }

  const first = await publish(buildPassport(snapshot, subject), 0, 'passport-v1.json');
  const amount = parseEther('1');
  const order = await new ContractFactory(
    artifacts.DemoPayment.abi,
    artifacts.DemoPayment.bytecode,
    a,
  ).deploy(b.address, c.address, bindingHeight + 100, { value: amount });
  const ordered = await order.deploymentTransaction().wait();
  const before = await provider.getBalance(c.address, ordered.blockNumber);
  const delivered = await (await order.connect(b).execute()).wait();
  const after = await provider.getBalance(c.address, delivered.blockNumber);
  assert.equal(after - before, amount);
  const execution = decodeDemoPayment(ordered, delivered);
  const settled = { ...snapshot, throughHeight: delivered.blockNumber, executions: [execution] };
  const addressReport = buildPassport(settled, subject);
  const identityReport = buildPassport(settled, { kind: 'me-id', value: meId });
  assert.equal(addressReport.summary.completedTasks, 1);
  assert.equal(addressReport.observations[0].authorization, 'within_observed_grant');
  assert.equal(identityReport.observations[0].id, addressReport.observations[0].id);
  const second = await publish(addressReport, 1, 'passport-v2.json');
  assert.notEqual(first.digest, second.digest);
  const tampered = Buffer.from(json({ ...addressReport, throughHeight: 0 }));
  assert.notEqual(reportDigest(tampered), second.digest);
  await assert.rejects(
    registry.connect(b).publish.staticCall(subjectKey, 2, first.digest),
    /Unauthorized/,
  );
  await assert.rejects(registry.publish.staticCall(subjectKey, 1, first.digest), /StaleVersion/);
  await assert.rejects(registry.publish.staticCall(subjectKey, 2, second.digest), /UnchangedReport/);

  const identityAnchor = await publish(identityReport, 0, 'me-id.json');
  await save('receipts.json', { order: ordered.toJSON(), delivery: delivered.toJSON() });
  const evidence = {
    network: snapshot.network,
    registry: registryAddress,
    subjectKey,
    issuer: a.address,
    executor: b.address,
    recipient: c.address,
    paidWei: after - before,
    receipt: delivered.hash,
    paymentBlock: delivered.blockNumber,
    anchors: [first, second],
    identityAnchor,
  };
  await save('verification.json', evidence);
  await writeFile(join(directory, 'index.html'), renderResult(evidence));
  if (process.argv.includes('--check-testnet')) {
    const probe = await probeTestnet(join(directory, second.filename), artifacts.RegistryProbe);
    assert.equal(probe.matchedDigest, second.digest);
    await save('meta-earth-probe.json', probe);
    await writeFile(join(directory, 'index.html'), renderResult(evidence, probe));
    console.log('PASS · Meta Earth beta, block', probe.block, '· read-only registry round trip');
  }
  console.log('PASS · EVM payment, address and identity reports, versioned commitments');
  console.log(join(directory, 'index.html'));
});
