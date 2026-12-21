# Request an assessment from a lending contract

[Live view](https://spec2ship-passport-m85o.onrender.com/assessments.html) · [Read current state](https://spec2ship-passport-m85o.onrender.com/api/assessments) · [Deployment records](../../src/assessment/deployment.json) · [ABI](../../src/assessment/abi.json)

An approved institution can commission a separate analysis of the approved public Rillo test account. The borrower does not need to sign that request. The service does not enroll the borrower in a public score registry. The test lender never issues a loan. The test institution demonstrates control of a provisioned account. It has no independently verified legal identity.

## Testnet run on 21 December 2026

[Public EVM receipts and checkpoints](assessment-run.json) · Request 1 · UTC

| Event | Time | ME Hub block and transaction |
|---|---|---|
| Institution registry | 05:55:26 | [5,961,529](https://www.explorer-testnet.me/en-US/transactions/36B5A560DA8E992222A4313D3A9010A21D8E1499524DAF8794B12B26FF8153CE?netType=hub) |
| Assessment oracle | 05:55:36 | [5,961,531](https://www.explorer-testnet.me/en-US/transactions/C3C1914C52256631479811B4F02C040C1194794616FB974FE7E667094615A53E?netType=hub) |
| Lender | 05:55:45 | [5,961,533](https://www.explorer-testnet.me/en-US/transactions/6B88FFE02D1622AD24CC41FB540877FB1CEC261A0246006E25D7464CE496A2C0?netType=hub) |
| Institution approved | 05:55:50 | [5,961,534](https://www.explorer-testnet.me/en-US/transactions/6F81FD90539D693D72FCE73902314A783D9AFBA20664A6A38B3040E43B57F647?netType=hub) |
| Allowance for two actions | 06:03:13 | [5,961,624](https://www.explorer-testnet.me/en-US/transactions/B3FA33A3CCCE0E6E481D0774C7D6CF6E20518851916CDB97CB18D499AC92A650?netType=hub) |
| Two actions delegated | 06:03:18 | [5,961,625](https://www.explorer-testnet.me/en-US/transactions/3A5B9C68684FF1A1ACA3FE238BE7425CC3526EC18841864C861B44EB0257F1D8?netType=hub) |
| First request and escrow | 06:03:23 | [5,961,626](https://www.explorer-testnet.me/en-US/transactions/5E6FF1F88575F42196950B34D9676D5C39C8A8DE496FA427EB75121283412BD0?netType=hub) |
| Rated callback and settlement | 06:03:52 | [5,961,632](https://www.explorer-testnet.me/en-US/transactions/FC16CC6C1DA0F8076D0B358F0BF1FF2D0AB1435015022A86B9A2F6A4EA80087A?netType=hub) |
| 24-hour subscription | 06:04:32 | [5,961,640](https://www.explorer-testnet.me/en-US/transactions/91BF532FEC134DF6AB417C232C9E3543E842EE569BF2FEDB9AD9A36F93848231?netType=hub) |
| Monitoring callback | 06:04:51 | [5,961,644](https://www.explorer-testnet.me/en-US/transactions/E94CD5E27E1272B064CA0E1D6E7E8CDF522BC450892E6BBED8B853AC09751D07?netType=hub) |

The first callback reached the lender 29 seconds after the request by block time. The lending contract verified both versions and reported below threshold. The authorized client checked the signature and recomputed both private results from the original Rillo activity at the indicated source heights. The second publication followed the subscription. No change in score or new borrower activity was observed in that interval.

The first two source heights were 5,961,625 and 5,961,637. The worker reads six blocks behind the Hub head. The next successful scan reached 5,961,649 at 06:05:54 UTC, after both callbacks. That last check is a service observation, not a third callback. An independent observer can compare the latest successful check in the public API while the service is available. The 24-hour subscription ends at 06:04:32 UTC on 22 December 2026. The test covers startup and repeated checks, without a full-day uptime measurement. No renewal was scheduled. The agent budget and token allowance both reached zero.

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
- Run `node scripts/assessment/verify.mjs --deployment-only` for a public deployment check. Run `npm run assessment:verify` for receipt replay after the run record is present. Historical calls require an RPC serving those blocks. During the subscription, add `-- --live` to check the current service observation against the chain and require a scan within five minutes. After expiry use the historical command alone. Public replay can verify payments and on-chain decisions. An authorized buyer is required to reproduce the private verification.
- Run `node scripts/assessment/browser.mjs` with Chrome for the hosted mobile and desktop views. The public workbench is read-only. Deployment and purchase scripts are separate, testnet-only operator actions. Their local journals and credentials stay outside the repository.
