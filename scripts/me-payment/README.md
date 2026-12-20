# Direct Meta Earth testnet settlement

This isolated institutional checkout uses the existing report API, SDK buyer, merchant, reconciliation and delivery code. The institution and facilitator run on loopback. The live chain endpoint is pinned to Meta Earth EVM testnet, chain 400. Rillo evidence comes from the ME Hub testnet. The [hosted checkout](../../deploy/harbor/README.md#settle-and-recover) uses a separately pinned deployment of this same test asset. Its orders and relay are independent of this isolated runner.

[Public facilitator discovery](https://www.x402.org/facilitator/supported) did not advertise `eip155:400` on 2026-12-20. The private test facilitator uses [x402 v2 exact on EVM](https://github.com/x402-foundation/x402/blob/main/specs/schemes/exact/scheme_exact_evm.md) with EIP-3009. A one-time test token issues exactly 1 RPTEST to the new buyer. The institution authorizes 0.01 RPTEST. Only the relay pays gas in test MEC. RPTEST has no value, redemption or claim on USDC. No registry is needed.

## Verify in stages

Install with `npm ci`. Use Node 24, Foundry Anvil, Chrome and the [local PostgreSQL setup](../../docs/risk-passport/institutional-checkout.md#try-a-purchase). Never set a remote database URL for these runs. New runs use a separate schema with its own token pin.

| Command | What it proves |
|---|---|
| `npm run verify:me-payment` | Local contract, quote and payment binding, three-block wait, repeat rejection and profile isolation |
| `node scripts/me-payment/preflight.mjs` | A real RPC simulation of token creation and SDK authorization in one `eth_call`. No broadcast |
| `node scripts/me-payment/run.mjs` | Live Rillo address lookup with a local Anvil payment, delivery and repeat pickup |
| `node scripts/me-payment/run.mjs --testnet` | Explicitly deploys the test token and authorizes one payment on ME testnet. Requires a funded dedicated relay |

For the last command use a newly created, never-used, test-only relay with its key in `tmp/harbor35/relay.key` (owner-only permissions). Fund only its public Hub address from the [official Hub faucet](https://www.mec.me/en-US/faucet). The runner checks the network, gas estimate and balance before deployment. Stop on any account mismatch. Never send a private key to the faucet or store one in the repository.

The live folder `tmp/harbor35/live` contains private recovery files. Keep the folder and its paired database together. Never upload that directory. The original quote is pinned before acceptance. A payment attempt is committed before any signature leaves the loopback API for the relay. If an interruption precedes submission and the order is still unpaid with no reservation or transaction marker, the same command may approve that same order again. Once there is an attempt, recovery only reconciles and collects. For a reverted relay transaction, the original nonce stays pending until a matching transfer is found or an expired, unused authorization is confirmed. If an interrupted deployment has a marker but no transaction record, inspect the relay nonce and receipt before taking further action. Do not create a replacement order to resolve uncertainty.

For a completed live run check `evidence.json` for `live: true`, the contract creation and payment transactions, report identifier, signatures, receipt digest and acknowledgment. The buyer re-reads the payment with a separate client on the same RPC. Verify the successful receipt, canonical block, exact token, single matching authorization and transfer, nonce, both balances and one delivery. A paid order produces an English HTML report and PDF with demonstrator signatures. Only the transfer is on-chain. A simulated result, block height or quote alone cannot establish payment.
