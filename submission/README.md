# Risk Passport for Meta Earth

**Spec2Ship · @thinkRay · HARBOR 2026 · On-chain finance and trading**

[Live demo](https://spec2ship-passport-m85o.onrender.com/) · [English overview](Spec2Ship_Overview.pdf) · [Download the 4:44 walkthrough](https://raw.githubusercontent.com/3956ray/Spec2Ship/917a31662d07e36c6e169036ded21ce56f3015f3/submission/Spec2Ship_Demo.mp4) · [English captions](Spec2Ship_Demo.en.srt)

A borrower repaid six loans. Two payments arrived late. Risk Passport connects each transaction to the loan terms so a lending team can see which deadlines the borrower missed.

## Try it without a wallet

1. Open [Rillo](https://spec2ship-passport-m85o.onrender.com/examples/rillo.html). Search for **T11** in **All transactions**. The repayment settled after the deadline. **T13** shows a request blocked by a credit freeze.
2. Save the interactive HTML and its companion PDF. Open **Verification** in the saved HTML and select the PDF. An edited copy should fail the check. Ask the issuer separately about current status.
3. Open [ME Guardian](https://spec2ship-passport-m85o.onrender.com/examples/guardian.html). On **T02**, compare the approved recipient with the requested one. The vault blocked the transfer. This separate example compares three payment decisions with their expected outcomes. It gives no agent grade.

4. Open the [Risk Passport Registry](https://spec2ship-passport-m85o.onrender.com/registry.html). Click **Check on chain**. The separate test wallet has revoked status. Compare that result with the three historical decisions.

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
| 03:58 | A separate test wallet opts into two synthetic scores. The example lender checks the current version, digest and threshold. |
| 04:28 | Check the revoked score on chain and inspect earlier transactions. |

[Order, transaction and file hashes](hosted-me.json) · [Operator instructions](../deploy/harbor/README.md#settle-and-recover)

RPTEST is a test token with no redemption value. The payment record covers the report fee. The lending activity comes from ME Hub. The [archived Base Sepolia order](testnet.json) belongs to an earlier demonstration.

## Verify the registry and lender

On 21 December 2026 the team deployed [RiskPassportRegistry](https://www.explorer-testnet.me/en-US/transactions/79A99DDE19729E76FF8F9E2C1112B55A311C141EE2BB6DE2E40DBDBB5CDB5D71?netType=hub) and [LendingProtocolDemo](https://www.explorer-testnet.me/en-US/transactions/4418F4200F3278104CE5C5EA0DAB259F8511259003A3770076B9DBCD7A34AE61?netType=hub) on Meta Earth EVM testnet 400. The contracts ran with a dedicated consenting wallet and synthetic scores. No customer report was published. No loans were issued.

| Registry transaction | Score | Lender check | Result |
| --- | --- | --- | --- |
| [Publish v1](https://www.explorer-testnet.me/en-US/transactions/9E5CCD0EF7D249749AB8BE636E98F10BD4A50BADDABCFAD19E4EB839F04C4F48?netType=hub) | 88.2 | [Block 5,959,732](https://www.explorer-testnet.me/en-US/transactions/CAAEE86FEACC3742251ADFD65A1F91B794B8E2BEBE447B02D205BDD935E795EF?netType=hub) | Below threshold |
| [Update v2](https://www.explorer-testnet.me/en-US/transactions/8E19E2B536AD84E328F74F401A66AA894EE674B203E06A12549F8A2F8FA43F30?netType=hub) | 94.1 | [Block 5,959,735](https://www.explorer-testnet.me/en-US/transactions/3C2C2AC46DCB907CD197C54FAF48E42EEE2EF2A371D7211E7AB8A5D74898286C?netType=hub) | Meets threshold |
| [Revoke v2](https://www.explorer-testnet.me/en-US/transactions/DEF51B2E7BC87577DD8E1697C61E17670AE59F82F466066FF0C9EDF935E50FFB?netType=hub) | Unavailable | [Block 5,959,739](https://www.explorer-testnet.me/en-US/transactions/1C8F254727296E1310EA48F8D8E08E760AE25514747AADAD5C3F6BB1D62B80DD?netType=hub) | Unavailable |

After installing dependencies, run `npm run registry:verify` to verify all eight transactions and current status. This uses public nodes and needs no signing key. Both historical scores fall in band B. The lender independently sets a minimum of 90. [Contract addresses and receipts](../web/registry-evidence.json) · [Integration guide](../docs/risk-passport/registry.md)

## Run the project

[Final source and evidence](https://github.com/3956ray/Spec2Ship/tree/a3319d0eb8f20de3ce3d0d8745b5f0db8e493f8e) · [Original checkout build](https://github.com/3956ray/Spec2Ship/tree/6a25bce57707fd1752e3b96fd6463f111a02dfd0) · [Local procurement lab](../docs/risk-passport/institutional-checkout.md#try-a-purchase) · [Hosted setup](../deploy/harbor/README.md)

Use Node.js 24 and Chrome or Chromium. The source revision includes the public receipt. Subsequent submission commits update the review materials.

```sh
git clone https://github.com/3956ray/Spec2Ship.git
cd Spec2Ship
git checkout a3319d0eb8f20de3ce3d0d8745b5f0db8e493f8e
npm ci
npm start
```

Open [the local site](http://127.0.0.1:4173/). The local procurement lab uses PostgreSQL 17 and its own test currency. The hosted workbench requires an institution code and uses the ME testnet payment profile. The free service may take a minute to wake up. If the temporary database expires, reviewers can still use the recording and local examples.

The public PDF omits the captain's registration identifier. The organizer copy is kept separately.
