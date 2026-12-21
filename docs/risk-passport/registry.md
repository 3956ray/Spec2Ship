# Archived Risk Passport Registry on Meta Earth

For the current Rillo feed and signed monitoring receipts, see [P38–P40](feed.md). The contracts below belong to the earlier consent demonstration.

A lender can check whether a particular score is still usable at the moment it makes a decision. The example accepts an active score of at least 90.0. It never transfers funds, sets credit limits or originates loans.

[Open the English demo](https://spec2ship-passport-m85o.onrender.com/registry.html) · [Eight receipts and addresses](../../web/registry-evidence.json) · [Issuer contract](../../contracts/RiskPassportRegistry.sol) · [Sample lender](../../contracts/LendingProtocolDemo.sol)

## What changed

| ME EVM testnet (400) | Address |
|---|---|
| RiskPassportRegistry | `0x476c776EBE62eA0881D3ECEeF1Bf5E1969466b87` |
| LendingProtocolDemo | `0x4d16828c952579888ADc745A336206C5C640054E` |
| Consenting test wallet | `0x9375F3CfE81D2FC651e62f2E3b71Af18694c1025` |

| Registry action | Block | Score | Lender check block | Decision |
|---|---:|---|---:|---|
| Publish v1 | 5,959,731 | B · 88.2 | 5,959,732 | Below threshold |
| Update to v2 | 5,959,734 | B · 94.1 | 5,959,735 | Meets threshold |
| Revoke v2 | 5,959,737 | Unavailable | 5,959,739 | Unavailable |

These are real testnet calls using two **synthetic** snapshots of a dedicated EVM wallet. The [generator](../../scripts/registry/sample.mjs) applies the existing behavior model to 15 fictional transactions. Four of six repayments were on time in v1 and five of six in v2. Three dimensions cover 85% of the weight. Both scores fall in band B. The threshold is the lender's own rule. The separate Rillo purchase remains unchanged. Ordering a report never publishes a score.

## Reproduce the checks

Use Node.js 24 and `npm ci`. Run `npm run registry:verify` from the repository root. This reads public ME EVM and Hub data, requires no wallet, and sends no transaction. It compares two contract creations to the pinned Solidity build, checks the runtime hashes, recomputes both digests and consent signers, and matches three registry events to three lender decisions. The explorer uses Hub hashes. Each receipt also includes the EVM hash for RPC clients.

For the web view run `npm start` and open [the registry](http://127.0.0.1:4173/registry.html). The live view is pinned to this terminally revoked demonstration. It compares both contracts at one recent block and checks that the block hash held. A temporary read failure returns HTTP 503 and leaves the transaction history visible. Concurrent requests share one read with a three-second cooldown. RPC availability and accuracy remain external dependencies.

## Integrate a lender

Pin chain 400, the deployed contract addresses, runtime hashes, issuer and model. The [reader](../../scripts/registry/read.mjs) shows the ABI calls. A consumer should match the expected subject, version and digest supplied with its own approved snapshot, in the same transaction as its decision.

1. Call `lookup(subject)` for the current entry and status. Status values are Missing (0), Active (1), Expired (2) and Revoked (3). Only an active entry has a usable score. The Solidity value is in tenths. A zero in an inactive entry must never be treated as a score.
2. Call `verify(subject, version, digest)` for the expected snapshot. Only the current active match returns true. The registry authenticates the issuer's attestation. It does not independently calculate loan history or validate the underlying observations.
3. The sample lender's `evaluate(subject, version, digest)` returns Unavailable (0), BelowThreshold (1) or MeetsThreshold (2). Its optional `check` transaction emits a Checked event. Past events cannot authorize future decisions. Defer on failed reads.
4. Only the immutable issuer can publish. The subject signs each EIP-712 snapshot, including the issuer, model, next version, observation block, expiry, score, coverage and report digest. The domain binds chain and registry. The digest is Keccak-256 over the exact UTF-8 JSON produced by the generator. Use the original bytes. Observation blocks strictly increase. Validity is capped at seven days at publication. This run used 24-hour snapshots.
5. The issuer or wallet can revoke the current version permanently for this subject in this deployment. Public transaction history stays readable. No buyer details, signed customer reports or third-party risk scores belong in the demo. The older local PassportRegistry digest experiment and the x402 token have separate roles.

For isolated development run `npm run verify:registry` with Anvil. The separate one-shot launch script writes to a public testnet and is excluded from verification. Keep its entire private run directory outside evidence packages. Never invoke it to replay the demo.
