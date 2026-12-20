# Running the hosted HARBOR demo

The [Render blueprint](../../render.yaml) defines a single web service and private PostgreSQL 17 database in Singapore. This temporary deployment has no availability guarantee. The [free plan](https://render.com/docs/free) can sleep when idle and its database expires after 30 days. The buyer grant lasts 28 days. Keep the signed originals separately.

## Provision a separate test institution

1. Use a fresh checkout. Install the dependencies and complete local database setup in the [checkout guide](../../docs/risk-passport/institutional-checkout.md#try-a-purchase). The operator needs a local test treasury and public merchant configuration. Never reuse a production wallet.
2. Run `node deploy/harbor/buyer.mjs init` once. Keep the operator files local. Supply only the three emitted public addresses in Render. Check the source branch, both free plans, empty database IP allowlist and disabled automatic deployments. Let the platform generate the issuer seed. Do not rotate the seed or replace the database mid-demo.
3. Verify `GET /api/commerce/ready`, the public samples and the workbench. Anonymous `GET /api/commerce` should return 401. Read the public quote signer from the trusted service startup log. Pin it once with `node deploy/harbor/buyer.mjs pin https://YOUR-SERVICE.onrender.com QUOTE_SIGNER_ADDRESS` using the actual host and signer.
4. For an existing installation, run `node deploy/harbor/buyer.mjs login` to refresh the eight-hour operator session and `node deploy/harbor/buyer.mjs ticket` from an interactive terminal. Enter the code in the institution page within 90 seconds. The browser session lasts 30 minutes. Never put a code in a URL, recording or repository.

## Settle and recover

Use the live Rillo lookup, check the returned subject, choose x402, download the signed quote and confirm the order. The operator must separately approve spending test USDC on Base Sepolia. For a new approved order only, `node deploy/harbor/buyer.mjs pay ORDER_ID /path/to/quote.json` submits a test payment. The signer stays on the operator device. Check the pinned signer, network and expected amount before running the command.

If interrupted, check the original order. Use `node deploy/harbor/buyer.mjs resume ORDER_ID` for recovery without a new signature. Keep the original quote and authorization marker. Pending transfers may need reconciliation. A received order supports **Pick Up Again**. Use the saved HTML and PDF for offline integrity checks. Consult the issuer for current status.

Run `RP_COMMERCE_TEST=1 node --test tests/commerce-harbor.test.mjs` against an isolated local test database to exercise the session and origin checks. These tests do not move funds.
