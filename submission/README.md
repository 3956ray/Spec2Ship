# Risk Passport for Meta Earth

**Spec2Ship · HARBOR 2026 · On-chain finance and trading**

Ray, JingGuo and Zhiyuan

[Live demo](https://spec2ship-passport-m85o.onrender.com/assessments.html) · [English overview](Spec2Ship_Overview.pdf) · [3:08 walkthrough](Spec2Ship_Demo.mp4) · [English captions](Spec2Ship_Demo.en.srt)

An approved lender's agent ordered an independent assessment of a public Rillo test account. **Request #1** returned a verified result in **29 seconds** by block time. The score of **88.2** fell below the lender’s minimum of **90**. The test lender issued no loan.

## Try it without a wallet

1. Open [Lending API](https://spec2ship-passport-m85o.onrender.com/assessments.html) and select **Refresh**. Compare the institution, report status and threshold decision. Only authorized readers can open the signed details.
2. Compare the first callback and the monitoring update in the [transaction timeline](../docs/risk-passport/assessments.md). The live page can show a later version or an expired report. The [recorded receipts](../docs/risk-passport/assessment-run.json) preserve the first two versions. The third callback has a separate receipt below.
3. Open the separate [public Rillo example](https://spec2ship-passport-m85o.onrender.com/examples/rillo.html). Under **All transactions**, search for **T11** and **T13**. The first repayment was late. The credit freeze blocked the second request. Both help explain the score.
4. [Run the read-only verifier](#run-the-project) to check the contract records and fees. Only the authorized client can verify the private report against the requested address.

## Video guide

The [walkthrough](Spec2Ship_Demo.mp4) combines the testnet transactions from 21 December 2026, excerpts from the authorized test client, public interface recordings and diagrams of the contract calls. All times below are video positions. Pages 2–5 of the [PDF](Spec2Ship_Overview.pdf) link to the evidence.

| Time | What to check |
| --- | --- |
| 00:07 | Open the public assessment for request #1. The recording shows version 2 at 06:18 UTC. |
| 00:11 | Search for T11 and T13 in the public Rillo example. The first payment arrived late. The freeze blocked a separate request. |
| 00:29 | The registry checks the lender’s authorization. The treasury delegates two actions and approves 0.02 RPTEST. |
| 00:45 | The agent submits a unique ticket and an encrypted address. The oracle holds 0.01 RPTEST. |
| 01:06 | The service scores 15 of 17 records. The borrower repaid four of six loans on time. |
| 01:34 | The service compares the score with 90 off chain and signs the detailed report. |
| 01:43 | The oracle delivers the threshold result and releases the fee. The lender verifies that the result is valid. |
| 01:58 | An authorized reader can obtain the signed assessment. The contract response omits the exact score and borrower address. |
| 02:14 | The agent buys 24 hours of monitoring for another 0.01 RPTEST. The client verifies 88.2 again at block 5,961,637. |
| 02:28 | By 06:17:47 UTC the monitor had recorded 26 checks. |
| 02:35 | [The third callback at 06:29:17 UTC](https://www.explorer-testnet.me/en-US/transactions/098809E5B45CCA25510E112983120B1E987434E2DDD609A9406513F74FA63E27?netType=hub) confirms a result below 90. We did not independently recompute this version’s exact score. |
| 02:42 | By 06:37:17 UTC the service had recorded 64 checks through ME Hub block 5,962,032. Total service fees stayed at 0.02 RPTEST. The subscription runs until 06:04:32 UTC on 22 December with no automatic renewal. |
| 02:50 | Run `npm run assessment:verify` to check the first two callbacks. Use the separate link above for the third. |

## Other examples

- [ME Guardian](https://spec2ship-passport-m85o.onrender.com/examples/guardian.html) shows one payment and two blocks. Compare the approved and requested recipients in T02. These checks describe the vault’s behavior.
- [Live score feed](https://spec2ship-passport-m85o.onrender.com/feed.html) shows a separate historical replay. The 85.8 to 88.2 change belongs to that replay.
- [Institutional workbench](https://spec2ship-passport-m85o.onrender.com/institution.html) uses x402 for a downloadable report. The earlier order HARBOR-ME-01 is separate from the direct contract escrow for request #1.

[Order, transaction and file hashes](hosted-me.json) · [Operator instructions](../deploy/harbor/README.md#settle-and-recover)

RPTEST is a test token with no redemption value. The payment record covers the report fee. The lending activity comes from ME Hub. The [archived Base Sepolia order](testnet.json) belongs to an earlier demonstration.

## Live feed and signed receipts

On 21 December 2026 the scheduled worker caught up from ME Hub block 5,792,424 to 5,960,814. It found one [Rillo repayment](https://www.explorer-testnet.me/en-US/transactions/7E61BB4D41EA2DDD37207137E80A3B0995CD06AE8544EFF514B9421D66053911?netType=hub) from 11 December. The test shows how the service processes historical activity. The borrower did not participate in the demonstration. The [registry](https://www.explorer-testnet.me/en-US/transactions/9B611445CC1D75B997D93987C89359EFF26F178003505489375B1A275B3F2D44?netType=hub) stores this public report separately from personal scores.

| Version | ME EVM block | Activity score | [Sample lender](https://www.explorer-testnet.me/en-US/transactions/62E0B3D090376BEFC7B0D106F5FADE2D02492863BE04AD9B598C17A072BA5B13?netType=hub) | Signed evidence |
|---|---|---|---|---|
| [1 · Historical baseline](https://www.explorer-testnet.me/en-US/transactions/CD7B3ECD5827B476CF596C13DF9236B87A76A04FC4EDFD41BE7C95CE3A49EF6B?netType=hub) | 5,960,810 | B · 85.8 | Unavailable for a current decision | [Notice and receipt](feed/1.json) |
| [2 · Automatic update](https://www.explorer-testnet.me/en-US/transactions/F6C932D03795AB55289910BEC97332B5D3B19532B139EDDF070A5AF528565E12?netType=hub) | 5,960,822 | B · 88.2 | Verified, below 90 | [Notice and receipt](feed/2.json) |

The lender read the updated digest and rejected the previous one. No funds were lent. For version 2 the issuer recorded confirmation at 04:57:45.479 UTC. The Harbor-Lab demonstration agent logged receipt at 04:57:51.389 and the service signed the acknowledgement at 04:57:53.919. The local receipt time is an observation. Both the event and the acknowledgement carry issuer signatures. These times describe one polling run.

Run `npm run feed:verify` to recheck both deployments, source data, publications, lender calls and receipts. [Integration guide](../docs/risk-passport/feed.md) · [Public pins](../src/feed/deployment.json). The current feed can change as the monitor renews the report.

## Earlier opt-in test with synthetic data (archive)

On 21 December 2026 the team deployed [RiskPassportRegistry](https://www.explorer-testnet.me/en-US/transactions/79A99DDE19729E76FF8F9E2C1112B55A311C141EE2BB6DE2E40DBDBB5CDB5D71?netType=hub) and [LendingProtocolDemo](https://www.explorer-testnet.me/en-US/transactions/4418F4200F3278104CE5C5EA0DAB259F8511259003A3770076B9DBCD7A34AE61?netType=hub) on Meta Earth EVM testnet 400. The contracts ran with a dedicated consenting wallet and synthetic scores. No customer report was published. No loans were issued.

| Registry transaction | Score | Lender check | Result |
| --- | --- | --- | --- |
| [Publish v1](https://www.explorer-testnet.me/en-US/transactions/9E5CCD0EF7D249749AB8BE636E98F10BD4A50BADDABCFAD19E4EB839F04C4F48?netType=hub) | 88.2 | [Block 5,959,732](https://www.explorer-testnet.me/en-US/transactions/CAAEE86FEACC3742251ADFD65A1F91B794B8E2BEBE447B02D205BDD935E795EF?netType=hub) | Below threshold |
| [Update v2](https://www.explorer-testnet.me/en-US/transactions/8E19E2B536AD84E328F74F401A66AA894EE674B203E06A12549F8A2F8FA43F30?netType=hub) | 94.1 | [Block 5,959,735](https://www.explorer-testnet.me/en-US/transactions/3C2C2AC46DCB907CD197C54FAF48E42EEE2EF2A371D7211E7AB8A5D74898286C?netType=hub) | Meets threshold |
| [Revoke v2](https://www.explorer-testnet.me/en-US/transactions/DEF51B2E7BC87577DD8E1697C61E17670AE59F82F466066FF0C9EDF935E50FFB?netType=hub) | Unavailable | [Block 5,959,739](https://www.explorer-testnet.me/en-US/transactions/1C8F254727296E1310EA48F8D8E08E760AE25514747AADAD5C3F6BB1D62B80DD?netType=hub) | Unavailable |

After installing dependencies, run `npm run registry:verify` to verify all eight transactions and current status. This uses public nodes and needs no signing key. Both historical scores fall in band B. The lender independently sets a minimum of 90. [Contract addresses and receipts](../web/registry-evidence.json) · [Integration guide](../docs/risk-passport/registry.md)

## Run the project

[Final source and evidence](https://github.com/3956ray/Spec2Ship/tree/259fb9088cc08e94133b4031871fe53a78364dcf) · [Feed deployment source](https://github.com/3956ray/Spec2Ship/tree/7cd59c7fb6ce54470672787ed585179522e0542c) · [Original registry source and evidence](https://github.com/3956ray/Spec2Ship/tree/a3319d0eb8f20de3ce3d0d8745b5f0db8e493f8e) · [Original checkout build](https://github.com/3956ray/Spec2Ship/tree/6a25bce57707fd1752e3b96fd6463f111a02dfd0) · [Local procurement lab](../docs/risk-passport/institutional-checkout.md#try-a-purchase) · [Hosted setup](../deploy/harbor/README.md)

Use Node.js 24 and Chrome or Chromium. The source revision includes the assessment receipts, checkout record and both signed feed records. Subsequent submission commits update the review materials.

```sh
git clone https://github.com/3956ray/Spec2Ship.git
cd Spec2Ship
git checkout 259fb9088cc08e94133b4031871fe53a78364dcf
npm ci
npm run assessment:verify
npm start
```

From another terminal in the same directory, run `npm run feed:verify` with access to the public testnet. No wallet is needed.

Open [the local site](http://127.0.0.1:4173/). The local procurement lab uses PostgreSQL 17 and its own test currency. The hosted workbench requires an institution code and uses the ME testnet payment profile. The free service may take a minute to wake up. If the temporary database expires, reviewers can still use the recording and local examples.

The public PDF omits the captain's registration identifier. The organizer copy is kept separately.
