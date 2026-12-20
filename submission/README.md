# Risk Passport for Meta Earth

**Spec2Ship · @thinkRay · HARBOR 2026 · On-chain finance and trading**

[Live demo](https://spec2ship-passport-m85o.onrender.com/) · [English overview](Spec2Ship_Overview.pdf) · [Download the 4:06 walkthrough](https://raw.githubusercontent.com/3956ray/Spec2Ship/fabf4662dfa30fbf6fac4561c78874999087b2f3/submission/Spec2Ship_Demo.mp4) · [English captions](Spec2Ship_Demo.en.srt)

A borrower repaid six loans. Two payments arrived late. Risk Passport connects each transaction to the loan terms so a lending team can see which deadlines the borrower missed.

## Try it without a wallet

1. Open [Rillo](https://spec2ship-passport-m85o.onrender.com/examples/rillo.html). Search for **T11** in **All transactions**. The repayment settled after the deadline. **T13** shows a request blocked by a credit freeze.
2. Save the interactive HTML and its companion PDF. Open **Verification** in the saved HTML and select the PDF. An edited copy should fail the check. Ask the issuer separately about current status.
3. Open [ME Guardian](https://spec2ship-passport-m85o.onrender.com/examples/guardian.html). On **T02**, compare the approved recipient with the requested one. The vault blocked the transfer. This separate example compares three payment decisions with their expected outcomes. It gives no agent grade.

## Follow the purchase

The [video](Spec2Ship_Demo.mp4) follows **HARBOR-ME-01** on 20 December 2026. It combines the original lookup and confirmation screens, a narrated summary of the signed quote and payment records, and a return visit to download and verify the same order. The public examples are separate from the institution's files.

| Time | What to check |
| --- | --- |
| 00:21 | The buyer searches for Rillo borrower `me15703aqlkxhv93uacfez403hwzpn5y2883aaplt` in the [institutional workbench](https://spec2ship-passport-m85o.onrender.com/institution.html). The snapshot contains 17 ME Hub records through block 5,950,588. |
| 00:43 | The signed quote binds that snapshot to order `25e30495-65a9-41dd-abbc-f078ef523336`. Confirming the order leaves delivery locked until payment. |
| 01:06 | The buyer signs one x402 v2 authorization locally. A relay pays gas in test MEC. [The transfer of 0.01 RPTEST](https://www.explorer-testnet.me/en-US/transactions/A2808587411B7B2597EE27BFD5AA307164CC6EC05DD120353800314E1B5E260C?netType=hub) appears in ME EVM testnet block 5,950,605 at log 7. |
| 01:31 | The buyer's balance falls from 0.99 to 0.98 RPTEST. The merchant's rises from 0.01 to 0.02. The issuer signs the delivery certificate off-chain at 15:00:15 UTC. |
| 01:48 | The institution has acknowledged receipt. A second pickup returns the same HTML, PDF, report data and signed manifest without another charge. |
| 02:03 | Fifteen transactions count toward a B grade of 88.2%. Four of six loans were repaid on time. [Inspect the first late repayment](https://www.explorer-testnet.me/en-US/transactions/1A2F79C73D3709699357AD60F77AD48E7F0C5655285A077DE5AB4C1BEAC330EE?netType=hub). |
| 02:56 | A modified PDF fails verification. The original passes. The agent also checked that the report was active at pickup. |
| 03:19 | A separate ME Guardian example shows one payment and two blocks. |

[Order, transaction and file hashes](hosted-me.json) · [Operator instructions](../deploy/harbor/README.md#settle-and-recover)

RPTEST is a test token with no redemption value. The payment record covers the report fee. The lending activity comes from ME Hub. The [archived Base Sepolia order](testnet.json) belongs to an earlier demonstration.

## Run the project

[Final source and evidence](https://github.com/3956ray/Spec2Ship/tree/d3debccb816902cfdce1b1577529702380f02f16) · [Hosted build](https://github.com/3956ray/Spec2Ship/tree/6a25bce57707fd1752e3b96fd6463f111a02dfd0) · [Local procurement lab](../docs/risk-passport/institutional-checkout.md#try-a-purchase) · [Hosted setup](../deploy/harbor/README.md)

Use Node.js 24 and Chrome or Chromium. The source revision includes the public receipt. Subsequent submission commits update the review materials.

```sh
git clone https://github.com/3956ray/Spec2Ship.git
cd Spec2Ship
git checkout d3debccb816902cfdce1b1577529702380f02f16
npm ci
npm start
```

Open [the local site](http://127.0.0.1:4173/). The local procurement lab uses PostgreSQL 17 and its own test currency. The hosted workbench requires an institution code and uses the ME testnet payment profile. The free service may take a minute to wake up. If the temporary database expires, reviewers can still use the recording and local examples.

The public PDF omits the captain's registration identifier. The organizer copy is kept separately.
