# Risk Passport for Meta Earth

[English](README.md) · 简体中文

Risk Passport 为借贷机构和 AI Agent 提供带签名的 Meta Earth 链上行为报告。你可以查看地址的还款记录、检查金库的付款决定，并从每项结论追溯到原始交易。

[在线体验](https://spec2ship-passport-m85o.onrender.com/) · [下载英文演示视频](https://raw.githubusercontent.com/3956ray/Spec2Ship/main/submission/Spec2Ship_Demo.mp4) · [阅读英文项目介绍](submission/Spec2Ship_Overview.pdf)

## 从两个例子开始

一笔还款在链上显示「成功」，却可能早已逾期。金库处理请求时，即使交易成功，付款也可能被拦截。打开任一份测试网报告，选择 **All transactions（所有交易）** 查看详情。无需连接钱包或登录。

| 想确认什么 | 在哪里查 | 报告里能看到什么 |
| --- | --- | --- |
| 借款人按时还款了吗？ | [Rillo](https://spec2ship-passport-m85o.onrender.com/examples/rillo.html) · 搜索 `T11` | 这笔还款在截止时间后到账。六笔借款中，四笔按时还清。 |
| 更换收款地址后，金库拦截了吗？ | [ME Guardian](https://spec2ship-passport-m85o.onrender.com/examples/guardian.html) · 搜索 `T02` | 申请中的收款地址和获批地址不一致，金库拦截了付款。 |

Rillo 报告评估地址行为。ME Guardian 报告只检查金库的付款决定，不给借款人评级。

## 安装与本机运行

安装 Node.js 24（含 npm）和 Chrome 或 Chromium。示例使用已保存的测试网记录，无需配置数据库或连接区块链节点。

```sh
git clone https://github.com/3956ray/Spec2Ship.git
cd Spec2Ship
npm ci
npm start
```

打开[本机首页](http://127.0.0.1:4173/)，选择 **Rillo Sample** 或 **ME Guardian Sample**。首次打开时会同时生成配套 PDF。如果程序找不到浏览器，请将环境变量 `CHROME_BINARY` 设为浏览器可执行文件的完整路径，再重启服务。

## 接入借贷流程

- [查看借贷评估结果](https://spec2ship-passport-m85o.onrender.com/assessments.html)。点击 **Refresh（刷新）**，分别查看评估结果是否仍然有效、借款人是否达到机构设定的门槛。
- [通过合约发起评估](docs/risk-passport/assessments.md)。已获授权的机构可以委托 Agent 发起请求，并订阅 24 小时监测。合约收到是否达标的结果，有权限的读者可以获取签名报告。
- [通过机构工作台购买报告](docs/risk-passport/institutional-checkout.md)。查询地址、确认报价，并在取件后验证文件。在本机运行采购服务还需安装 PostgreSQL 17。

[更新记录](CHANGELOG.md) · [MIT 许可证](LICENSE)
