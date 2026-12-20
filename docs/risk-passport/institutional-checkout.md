# Spec2Ship | Risk Passport

For [hosted institutional checkout](../../deploy/harbor/README.md#settle-and-recover), use x402 on Meta Earth testnet with 0.01 RPTEST. The following steps cover the separate local lab.

A lending team can review repayment history before it extends a line. An operations team can check whether a vault released funds when a recipient changed. A successful transaction alone answers neither question. Each report links the decision to its underlying Meta Earth testnet records.

## Run the English demo

Use Node.js 24, npm, and Chrome or Chromium. Set `CHROME_BINARY` to the browser executable if needed. The signed examples require no database, wallet or RPC connection.

```sh
npm ci
npm start
```

Open [Risk Passport](http://127.0.0.1:4173/) and choose a sample. The first visit prints the paired PDF locally. Use [Rillo](http://127.0.0.1:4173/examples/rillo.html) to follow the two late repayments. In [ME Guardian](http://127.0.0.1:4173/examples/guardian.html) compare the approved and requested recipients on T02. The vault paid one request and blocked two. Guardian shows control outcomes only.

### Try a purchase

The institutional demo also needs PostgreSQL 17, with `initdb` and `pg_ctl` on PATH. Run as a regular local user from the repository root. Use a clean checkout for a new test institution.

```sh
npm run commerce -- db
npm run commerce -- setup
npm run commerce -- start
```

If the database is running, skip `db`. For an existing installation, run `npm run commerce -- migrate` and restart the service. A dedicated PostgreSQL connection via `RP_DATABASE_URL` can replace the local database. Keep this variable, the local test keys, sessions, exports and `tmp/rp25` private. The service listens on loopback. Use the same `RP_PORT` across terminals if changing the default.

1. In a second terminal run `npm run commerce -- open buyer en`. This opens the [workbench](http://127.0.0.1:4850/institution.html) with a single-use, 90-second ticket. Browser access lasts up to 30 minutes. Test grants last seven days.
2. Choose Rillo and **Archived testnet sample** for a reproducible run. For a fresh read, choose **Live testnet lookup** and paste the address below. For Guardian enter one transaction hash per line. Review source, subject, record count, cutoff and price.
3. Enter a new case ID. Choose **Monthly invoice**, request a quote, review the terms and save the signed `quote.json`. Confirm explicitly. The test institution now owes 0.01 test USDC. The ledger shows an unpaid invoice.
4. Choose **Pick Up Verified Package**. Save HTML, PDF and `manifest.json` together. Keep the optional `report.json` for machine use. Place the files in `tmp/example-order` and the original quote in `tmp/quote.json`. Run `npm run commerce -- verify tmp/example-order tmp/quote.json`. Check for `signedFiles: match` and confirm receipt. Reopening the same order returns the original issued files.
5. Use `open reader en` or `open finance en` in place of `open buyer en` to inspect role separation. Finance sees ledger entries without the observed subject or download rights. Local browser cookies are shared across tabs. Refresh after switching roles.

### How to demonstrate payment

- **Direct transfer** stays locked until an authorized operator reconciles the transfer against the payer, order, payee, asset, network, amount, transaction and log index. The [statement format and suspense workflow](commerce.md) apply. A pasted hash cannot release a report.
- **x402** uses test USDC on Base Sepolia. The buyer reviews the subject, case, amount, payer and order ID in the downloaded quote. Only an operator with a funded test treasury should run `npm run commerce -- pay-order ORDER_ID tmp/received-ORDER_ID /path/to/quote.json`. This command can submit a test payment. The independent signing process checks the exact approval and an active unpaid order. Pending payments must be reconciled. To recover without signing again use `npm run commerce -- resume /path/to/quote.json tmp/received-ORDER_ID`. Refresh the workbench for the latest state.
- **Automated checkout test** runs with `npm run verify:checkout`. The SDK signs a real test authorization with disposable local keys. The facilitator and settlement receipt are simulated. No public payment is broadcast.

ME Hub and ME EVM supply evidence. Settlement takes place separately. The demo uses local test signatures. It makes no claim about a production registry, sovereign credit, a complete chain history or who controlled an address.

## Public evidence

| Scope | Testnet reference |
|---|---|
| ME Hub chain | `mechain_400-1` |
| Rillo contract | `me170zs9ujpen38ht74f3f2rwh8d9ssz2gzw88xzwl46rjkq6438ejqnn92cu` |
| Borrower address | `me15703aqlkxhv93uacfez403hwzpn5y2883aaplt` |
| ME EVM vault on chain 400 | `0x660d0E2046A8c76e05C742BB55405cf84b98453b` |

ME Guardian payment requests in sample order

```text
0xdfdb543611ee60a24d6e73eda616a23d76e8dffe45f395b4fbde91abe3ebe9e5
0x7294b82e31ef2733751aabef60acdb848b55678da9e17f0c544f1224b558bbb6
0x670031357cdc79f3c3e3ae307655e137bb468c3f19226707ce97c6e75a8c5940
```

[Adapter configuration](../../src/passport/protocol/config.mjs) · [Rillo evidence](../../fixtures/protocol/p17/agent.json) · [Guardian evidence](../../fixtures/protocol/guardian.json). The report links each record to its explorer. A live lookup can differ from the archived example. Unavailable data never silently falls back to the example.

## Agent integration

Use an authorized buyer session or the existing local API client. Keep tokens outside browser scripts and command history. All paths below are relative to `/api/commerce`. JSON requests use POST unless stated otherwise.

| Action | Request | Result |
|---|---|---|
| Find | `/search` with `{"sku":"rillo","address":"me1…"}` or `{"sku":"guardian","hashes":["0x…"]}` | Five-minute private search ID and summary. Up to 20 distinct vault requests for one subject. For archived inputs substitute `"sample":"agent"` or `"sample":"guardian"` for the address or hashes. |
| Quote | `/quotes` with `{caseId,requestId,sku,searchId,rail}` | Signed quote for that scope, price and pair. Rails are `invoice`, `direct` and `x402`. Store the quote independently. |
| Decide | `/orders/{id}/accept` or `/cancel` with `{}` | Budget and duplicate commitment checks. Use `/orders/{id}/status` or GET the board for recovery. |
| Settle | `/orders/{id}/pay` then `/sync` for x402 | An external buyer handles the 402 challenge and authorization. A pending response grants no pickup rights. |
| Receive | `/orders/{id}/pickup` with `{}` | HTML and PDF as base64, report, signed issuance certificate and delivery receipt in the manifest. |
| Acknowledge | `/orders/{id}/ack` with `{receiptDigest}` | Idempotent confirmation by a grant that retrieved this exact package. |

Use the same case and request ID on retry. A different request cannot reuse a consumed search. Use a new case for a separately approved repeat purchase. Legacy four-field catalog quotes remain available for archived inventory only. A customer-specific search never replaces that catalog. See [status and revocation](lifecycle.md) for independent current-use checks. Monitoring and paid renewal of custom scopes are not enabled automatically.

## Reliability and operating limits

- The search service admits two concurrent preparations per process and coalesces identical work. It checks permissions before reading and again before saving. RPC work has a 105-second deadline and printing a 90-second limit. Neither uses an open database transaction. Each grant can hold ten unquoted snapshots. The worker discards expired searches in bounded batches.
- PostgreSQL serializes consumption of each reservation, order confirmation against an institution's budget, and issuance against an entitled order. Files are prepared and sealed before quoting. The merchant issues a durable order certificate on the first eligible pickup and signs the delivery against the payment state. The same certificate survives retries. Storage for quoted orders needs an operator retention policy.
- Multiple processes can share the database and trusted merchant configuration. Pending settlement can be recovered by another worker. Check `GET /api/commerce/ready` after migration. Isolate the legacy authoring server from the institution service. Do not expose the local demo directly to the internet.
- Before a public rollout, provision a managed replicated database, backup and restore tests, externally managed issuer keys, authenticated HTTPS ingress, global quotas, independent RPC capacity and monitored worker queues. The isolated regression does not demonstrate availability across physical sites.

## Verification

Run `npm run verify:portal` for the desktop and mobile workflow in an isolated database schema. Use `npm run verify:portal -- --live` to read the three public Guardian transactions. Run `RP_SEARCH_LIVE=1 npm run verify:checkout` for a live Rillo read with simulated settlement. Run `npm run verify:product -- --chain --commerce` for the complete local matrix including Anvil. Verification output stays local. Use `git rev-parse HEAD` to identify the exact revision used for a demo.
