# Request an assessment from a lending contract

[Live view](https://spec2ship-passport-m85o.onrender.com/assessments.html) · [Read current state](https://spec2ship-passport-m85o.onrender.com/api/assessments) · [Deployment records](../../src/assessment/deployment.json) · [ABI](../../src/assessment/abi.json)

An approved institution can commission a separate analysis of the approved public Rillo test account. The borrower does not need to sign that request. The service does not enroll the borrower in a public score registry. The test lender never issues a loan. The test institution demonstrates control of a provisioned account. It has no independently verified legal identity.

## Contract flow on Meta Earth EVM testnet, chain 400

1. **P41 · Identify the buyer.** The operator grants a known consumer contract an organization ID, treasury, expiry and action budget. The treasury approves an exact RPTEST allowance to the oracle and delegates two actions to a separate test Agent. Replacing or revoking a grant invalidates its prior epoch. The institution grant lasts at most 28 days. Revoking an agent's purchasing authority does not revoke the institution's existing reports.
2. **P42 · Request once.** Obtain the signed encryption key from the public endpoint or a pinned offline copy. Verify the issuer and deployment before using [pack](../../src/assessment/private.mjs). Submit `requestAssessment(ticket, box)` through InstitutionalLender. A read only retrieves state. A paid transaction queues a new evaluation without an HTTP assessment order. Save the event ID. A ticket cannot be charged twice for this consumer. The service is asynchronous. A pending request has no usable score.
3. **P43 · Check the result.** The service reads confirmed ME Hub blocks, checks the Rillo evidence and runs the [behavior model](../../src/passport/protocol/behavior.mjs). It signs a private result. The oracle atomically calls the consumer and settles the initial escrow. Call `evaluate(id)` before use. Check the verified flag first. A valid below-90 result is distinct from an unavailable one. Fetch `GET /api/commerce/assessments?id=1` with a current buyer or reader session. Validate the envelope using `verifyPrivate`, compare the requested wallet, then recompute from the signed height. The [client](../../scripts/assessment/run.mjs) demonstrates those checks. The public interface shows the threshold outcome, digest, times and transaction metadata. No cleartext subject or exact score is supplied to the contracts. This does not hide timing or prevent inference from public test data.
4. **P44 · Continue monitoring.** Call `subscribeMonitoring(id, expectedUntil)` with the last known expiry (zero initially). A new subscription forces a fresh callback at a later source block. Subsequent changes and freshness renewals update the version. Intermediate scans advance the stored checkpoint without a payment. A later version can have an unchanged score. Cancel from the treasury to stop further monitoring. Check access and freshness separately at every use.

## Charges and recovery

| Event | Test charge | Result |
|---|---|---|
| First request | 0.01 RPTEST held | Released on a rated callback, including below threshold |
| Unrated first callback | Refunded automatically | No valid decision |
| Missing callback | Refund callable after 30 minutes or invalid mandate | Anyone may call `refund(id)` once. The funds return to the bound payer |
| Explicit subscription or extension | 0.01 RPTEST for each 24 hours | Paid immediately. No recurring debit. Cancellation ends monitoring without a prorated refund |
| Read, new version, check or retry | No additional service charge | On-chain transactions use test gas |

A refunded request still consumes an action from the grant. An invalid or unsupported sealed input can time out. Test scope is one configured lender, treasury and public Rillo sample. The client, worker and private verifier reject other wallets. A broader rollout requires a separate consent policy. This direct contract path uses RPTEST allowance and escrow. The separate institutional report checkout still uses x402.

## Operation and independent verification

The existing Render service runs a 30-second timer plus signed scheduler wakeups. A tick takes one due job per worker. The database discovers contiguous request IDs in batches of 64 and grants a four-minute lease. Another worker can reclaim an abandoned job after it expires. Workers can scan separate requests concurrently. A shared advisory lock serializes signing with the public feed. The pending nonce and deterministic transaction hash are saved before broadcast. Recovery checks the receipt, both contracts' events and two subsequent blocks before storing an encrypted version. Repeated failures back off. Investigate a stuck pending transaction against the pinned chain before intervening. Do not reset the signer nonce, discard pending records or purchase again.

Evidence and private results are sealed using a key derived from the hosted issuer seed. Preserve the original seed and database together when restoring service. Do not rotate the seed while requests are outstanding. Service recovery depends on the database, RPC, scheduler and hosted issuer. A single running region and one signer have no measured multi-region availability guarantee. The one-hour result lifetime is measured from the source block. When fresh data cannot be obtained, the result expires.

- Run `npm run verify:assessment` with local PostgreSQL and Anvil. This exercises a real historical repayment, competing workers, a lost broadcast response, tenant checks, refunds and revocation.
- Run `node scripts/assessment/verify.mjs --deployment-only` for a public deployment check. Run `npm run assessment:verify` for receipt replay after the run record is present. Historical calls require an RPC serving those blocks. Public replay can verify payments and on-chain decisions. An authorized buyer is required to reproduce the private verification.
- Run `node scripts/assessment/browser.mjs` with Chrome for the hosted mobile and desktop views. The public workbench is read-only. Deployment and purchase scripts are separate, testnet-only operator actions. Their local journals and credentials stay outside the repository.
