# Risk Passport for Meta Earth

**Spec2Ship · @thinkRay · HARBOR 2026 · On-chain finance and trading**

[Live demo](https://spec2ship-passport-m85o.onrender.com/) · [English overview](Spec2Ship_Overview.pdf) · [Download the 3:44 walkthrough](https://raw.githubusercontent.com/3956ray/Spec2Ship/223090abff22fca97b7f4374e7230103e433cf18/submission/Spec2Ship_Demo.mp4) · [English captions](Spec2Ship_Demo.en.srt)

## Two questions to try without signing in

1. **Did the borrower repay on time?** Open [Rillo](https://spec2ship-passport-m85o.onrender.com/examples/rillo.html) and find T11 in All transactions. The payment went through, but it was late. T13 shows a blocked borrowing request. An execution score alone misses that distinction.
2. **Did the vault pay the intended recipient?** Open [ME Guardian](https://spec2ship-passport-m85o.onrender.com/examples/guardian.html) and compare the two addresses on T02. The vault blocked payment. These three selected scenarios describe vault decisions. They do not establish who controlled the wallet.

Save either sample HTML and its companion PDF. Use Verification inside the saved HTML to check the matching PDF locally. Check current status separately with the issuer. Public samples are independent of the institution's private order.

## Current checkout on Meta Earth testnet

The institutional buyer used the public English workbench to look up a Rillo address, downloaded a signed quote and confirmed **HARBOR-ME-01**. The local payment client signed one x402 v2 authorization. A private facilitator in the hosted service submitted the transaction. The institution kept its payment key on its device.

| Stage | Result |
| --- | --- |
| Live address search | 17 ME Hub records through block 5,950,588 |
| Payment | [0.01 RPTEST on Meta Earth EVM testnet](https://www.explorer-testnet.me/en-US/transactions/A2808587411B7B2597EE27BFD5AA307164CC6EC05DD120353800314E1B5E260C?netType=hub), block 5,950,605, transfer log 7 |
| Reconciliation | The buyer balance went from 0.99 to 0.98 RPTEST and the merchant balance went from 0.01 to 0.02. The relay paid gas in test MEC. |
| Delivery | The signed quote, issuance certificate, payment reference and report files matched. The buyer acknowledged delivery and downloaded identical files again. |

[Public receipt details and file hashes](hosted-me.json) · [Operator instructions](../deploy/harbor/README.md#settle-and-recover). RPTEST is a test token with no redemption value. The demonstration issuer signs the order and report files off-chain.

## Recorded purchase on the previous payment network

On 20 December 2026 the institutional buyer opened [the workbench](https://spec2ship-passport-m85o.onrender.com/institution.html), looked up a specific address and saved the signed quote for **HARBOR-01**. The agent checked the quote before authorizing one payment. The workbench requires a one-time institution code. The recording follows that order through acknowledgment and a second pickup.

| Step | Observed result |
| --- | --- |
| Address lookup | ME Hub `mechain_400-1` through block 5,946,856, borrower `me15703aqlkxhv93uacfez403hwzpn5y2883aaplt` |
| Findings | 17 records, 15 scored transactions, four of six loans repaid on time. Grade B, 88.2%. [Inspect the first late repayment](https://www.explorer-testnet.me/en-US/transactions/1A2F79C73D3709699357AD60F77AD48E7F0C5655285A077DE5AB4C1BEAC330EE?netType=hub) |
| Order | `261b1a29-6807-407e-8a4e-58bcbc50bd7d`, quoted at 0.01 test USDC |
| x402 settlement | [Base Sepolia transfer](https://sepolia.basescan.org/tx/0xc1cbc97065ce4e8e130e53e09d327b0f8ceacd59f19c8c0e4d88bd484455e3b5), block 74,192,667, log 13. Two public RPC endpoints confirmed the transfer. |
| Issuance | 2026-12-20T09:53:24.873Z · signed package checked against the saved quote · active at pickup |
| Delivery | The buyer acknowledged receipt. The browser retrieved identical HTML and PDF files again. The original PDF passed verification and an altered copy failed. |

[Public run record](testnet.json) contains transaction references and file hashes. For this earlier order, Meta Earth supplied the activity records and Base Sepolia settled the report fee. The hosted service runs off-chain. The recording uses live browser captures, narrated payment summaries from the run and the separate Guardian example.

## Run the deployed code

[Deployed source](https://github.com/3956ray/Spec2Ship/tree/6a25bce57707fd1752e3b96fd6463f111a02dfd0) · [Institutional setup](../docs/risk-passport/institutional-checkout.md#try-a-purchase) · [Hosted demo operations](../deploy/harbor/README.md)

Use Node.js 24 and Chrome or Chromium. The local lab retains its original test currency. The hosted service selects the pinned ME payment profile at container startup.

```sh
git clone https://github.com/3956ray/Spec2Ship.git
cd Spec2Ship
git checkout 6a25bce57707fd1752e3b96fd6463f111a02dfd0
npm ci
npm start
```

Open [the local site](http://127.0.0.1:4173/). For a local institution use PostgreSQL 17 and the setup guide. The free hosted service can take a minute to wake up. The demo database is temporary. The recording and local examples remain available if it expires.

The public PDF omits the captain's registration identifier. The organizer copy is distributed separately.
