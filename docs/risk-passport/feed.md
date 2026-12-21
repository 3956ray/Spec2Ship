# Risk Passport on Meta Earth testnet

[Live feed](https://spec2ship-passport-m85o.onrender.com/feed.html) · [Read the public API](https://spec2ship-passport-m85o.onrender.com/api/feed) · [Contract addresses and transaction hashes](../../src/feed/deployment.json)

## What changed

A public Rillo test account repaid a loan in [Hub block 5,792,425](https://www.explorer-testnet.me/en-US/transactions/7E61BB4D41EA2DDD37207137E80A3B0995CD06AE8544EFF514B9421D66053911?netType=hub). Recomputing the two adjacent blocks with rp-behavior/2 gives 85.8 B and 88.2 B. The three applicable categories cover 85% of the weight. The public series starts one block before the repayment and catches up to the confirmed head. The source transaction predates the deployment. The first record is historical only. The lender checks the second record against 90. Neither score authorizes a loan.

## Integration

The issuer computes the score off chain. The registry enforces publisher, grant epoch, sequence, height, freshness and digest uniqueness. It does not recompute loan history. Verify the source independently with Node 24, `npm ci` and `npm run feed:verify`. A current read can differ from a past observation.

- On ME EVM chain 400, use the [registry ABI](../../contracts/RiskPassportFeed.sol) and [sample consumer](../../contracts/LendingFeed.sol). Pin code and addresses. Read all fields at the same recent block. The public test series accepts only `evaluateReport(digest)`. It cannot act as a wallet attestation.
- For a personal score, the owner of the corresponding 20-byte ME account calls `enroll(until)` from its EVM address. The deadline is a Unix timestamp up to 28 days ahead. This makes future Rillo scores public. Withdrawal is immediate via `withdraw()`. Past transactions remain public. Do not publish private reports. The demo worker also requires an active monitored live Rillo order.
- Use `verify(address,digest)`, `isValid`, `getScore` (tenths), `getGrade` and `getLastUpdated`. The lender's `evaluate(address,digest)` returns verification and threshold as separate booleans. A new epoch voids earlier grants. Revocation, expiry, stale data, unrated records and missing proof cannot authorize a decision. Recheck at the point of use.
- The signed scheduler triggers observations once a minute until 2027-01-17 09:45 UTC. The worker rechecks the Hub anchor and keeps six blocks of distance. One PostgreSQL advisory lock serializes the publisher across instances. A stored intent recovers the same hash. Unknown results are reconciled first. A sustained RPC outage can stall the queue. Inspect pending receipts and canonical blocks before any intervention. Never blindly resend with a new nonce.
- Changes trigger publication. Quiet feeds renew after 30 minutes. Validity stops at one hour from the source cutoff or earlier on grant expiry. A failed read cannot renew a score. The page reads the latest confirmed status on refresh. Hosted checks and x402 checkout use separate transactions.
- Authorized buyers and readers poll `GET /api/commerce/registry-alerts` and acknowledge a verified notice by posting its seq, digest and tx to the same path. This inbox is independent of order change notifications. The signed event and signed acknowledgement can be checked without a session. Receipts attest to a request from an authenticated demonstration tenant. This is a polling client, with no external customer delivery claim.

## Deployment boundary

The hosted test service runs on the existing demo database. The publisher has a fixed test gas budget. No mainnet or third-party wallet is used. Keep secrets, session files, database state and signing files outside Git. The archived P37 registry is a separate deployment. A fresh deployment requires new pins and fresh state. For full local regression see the [verification guide](verification.md).
