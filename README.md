# Risk Passport for Meta Earth

English · [简体中文](README.zh-CN.md)

Risk Passport helps lenders and their AI agents verify repayments and payment approvals on Meta Earth. Each signed report links its findings to the underlying transactions.

[Open the demo](https://spec2ship-passport-m85o.onrender.com/) · [Download the demo video](https://raw.githubusercontent.com/3956ray/Spec2Ship/main/submission/Spec2Ship_Demo.mp4) · [Read the overview](submission/Spec2Ship_Overview.pdf)

## Try two examples

A repayment can succeed after its deadline. A vault can successfully process a request by blocking it. Open either testnet report and select **All transactions** to see the difference. No wallet or sign-in required.

| Question | Where to look | What you'll find |
| --- | --- | --- |
| Did the borrower repay on time? | [Rillo](https://spec2ship-passport-m85o.onrender.com/examples/rillo.html) · Search for `T11` | The payment went through after the deadline. Four of six loans were repaid on time. |
| Did the vault pay the new recipient? | [ME Guardian](https://spec2ship-passport-m85o.onrender.com/examples/guardian.html) · Search for `T02` | The requested recipient differed from the approved one. The vault blocked the payment. |

The Rillo report scores address activity. The ME Guardian report evaluates the vault’s decisions without assigning a borrower grade.

## Install and run locally

Install Node.js 24 with npm and Chrome or Chromium. The samples use saved testnet records and run without a database or a blockchain connection.

```sh
git clone https://github.com/3956ray/Spec2Ship.git
cd Spec2Ship
npm ci
npm start
```

Open [127.0.0.1:4173](http://127.0.0.1:4173/) and choose **Rillo Sample** or **ME Guardian Sample**. The first request also generates the matching PDF. If the browser executable isn't found, set `CHROME_BINARY` to its full path and restart the server.

## For lending teams

- [Check an assessment](https://spec2ship-passport-m85o.onrender.com/assessments.html). Select **Refresh** to see whether the result is still valid and whether the borrower met the lender's threshold.
- [Request an assessment from a contract](docs/risk-passport/assessments.md). An approved lender can delegate a request to an agent and subscribe to 24 hours of monitoring. The contract receives the threshold result. Authorized readers can retrieve the signed report.
- [Order a report in the workbench](docs/risk-passport/institutional-checkout.md). Look up an address, review a quote and verify the delivered files. Running checkout locally requires PostgreSQL 17.

[Changelog](CHANGELOG.md) · [MIT license](LICENSE)
