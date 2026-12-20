# Risk Passport 2.5 机构采购与交付

> [P32 / P33 英文官网与指定范围采购](institutional-checkout.md) · 英文工作台支持实时查询和归档样本。用 `npm run verify:portal` 和 `npm run verify:checkout` 检查采购、签发与恢复。

> [2.7 已购报告监测](monitoring.md) · 用已成交订单定位监测系列，工作进程不持有买方资金，不自动购入新版。

> [2.6 状态、更新与撤销](lifecycle.md) 沿用此处的报价、付款、报告和收件授权。已配置旧库使用 `npm run commerce -- migrate` 后重启。原件停用后可按单免费取同一观察范围内的最新更正。新观察期只提供按需报价。

机构的采购 Agent 指定报告、案件和结算方式。风控人员收到签名报告，财务按订单和实际流水核账。测试商店提供 Rillo 借款与 ME Guardian 付款两份预制商品。前者查询 ME 测试网的历史快照，后者只核对选定场景。支付发生在 Base Sepolia。采购记录不会进入被查地址的评分或身份判断。

## 运行与分工

使用 Node 24、PostgreSQL 17 客户端和服务端工具、Chrome 或 Chromium。Linux 可用 `CHROME_BINARY` 指定可执行文件。以下命令在 Spec2Ship 根目录执行。

```sh
npm ci
npm run commerce -- db
npm run commerce -- setup
npm run commerce -- start
```

- `db` 在 `tmp/rp25` 建立仅供当前系统用户使用的数据库目录，Unix 套接字端口 55429，不开放 TCP。已有服务时跳过。停机可执行 `pg_ctl -D tmp/rp25/pg -m fast -w stop`。也可跳过 `db` 并让相关进程共用 `RP_DATABASE_URL` 指向专用 PostgreSQL 库，应用默认使用 `rp25` schema。
- `setup` 幂等安装表和索引，为本地演示机构建三个独立的测试地址和三种业务授权。只显示签名地址、收款地址和付款地址。报告由既有签发器另行签署，预先打印并核验后入库。目录仅供本机使用，勿上传、复制或替换其中的私钥、授权、票据和数据库文件。
- `start` 监听 [127.0.0.1:4850](http://127.0.0.1:4850/commerce.html)，每 5 秒检查到期的对账任务。可用 `RP_PORT=4851` 启动第二个进程，调用端使用相同端口。普通 `npm start` 默认关闭商业接口。
- 在另一终端运行 `npm run commerce -- open buyer` 打开采购页。`reader` 可查看本机构的报告和签收，`finance` 只读财务流水，无报告文件和观察地址。入口票据 90 秒内仅用一次，浏览器会话 30 分钟，测试授权 7 天。切换角色使用独立浏览器上下文或刷新；同一浏览器的本机站点共用会话。
- 演示额度以测试 USDC 计，单笔 0.01，每日 0.20，未结账单上限 0.10。按 UTC 接单日计算。付款人、收件组织、可供采购的商品均预先登记。管理员用 `revoke <grantId>` 撤回指定授权。2.6 的 `withdraw <最新htmlSha256> "<原因>"` 会永久撤销整个报告系列。已下载副本仍须按机构流程核对时效和当前状态。

## 采购和对账

| 结算方式 | 何时可取件 | 财务如何检查 |
|---|---|---|
| 月结 | 采购人确认订单，复核版本、期限和额度后生成一笔应收 | 以 `month` 导出账期内应收、已结、退款、冲销和当前未结余额。逐笔回单核销。未取件的未结应收可冲销 |
| 直接转账 | 财务确认带订单引用的到账并核销后 | 受信运维端导入复核过的对账单。无引用先待认领，同额不自动匹配 |
| x402 | 结算返回并独立核实授权与收款后 | 付款端和商家均校验固定金额。以网络、交易号、转账事件序号定位唯一实付 |

命令均加前缀 `npm run commerce --`。财务操作在独立后台执行，浏览器不能写入账目。

- `month demo-institution 2026-12` 输出当月 UTC 明细及各类发生额。金额为整数最小单位，1,000,000 单位等于 1 测试 USDC。未结余额是导出时点余额，待认领和退款分别列示。
- `statement <file.json>` 导入人工核实的测试对账单。输入为 `{org,entries:[{direction,network,transaction,logIndex,asset,from,to,amount,orderId}]}`。`direction` 取 `in` 或 `refund`。本期只认 Base Sepolia 指定测试 USDC，`amount` 为正整数字符串，`logIndex` 为非负整数。原路退款另填 `original` 对应原支付交易号。仅登记已发生的退款，不从本机发币。导入按整批事务提交。个人提交的交易号或截图不可当成受信对账单。
- `allocate <file.json>` 仅认领原无引用的实付，输入 `{org,reference,orderId,decision}`，`decision` 为审批编号。必须在原单有效期内收录、方向及金额一致。第二笔同额、超付、错币、错方向、异常引用转待核。错币流水的最小单位须回看原资产，不计入收入。`void <org> <orderId>` 冲销未取件且未核销的月结订单。
- 受信导入是人工对账接口，没有连接银行、ME 原生收款、自动转出或第三方清算。x402 到账只能由回执核对服务核销。

## Agent 购买一次

本期只支持 [x402 v2 的 exact 模式](https://docs.x402.org/schemes/exact)，[公共测试结算服务](https://www.x402.org/facilitator/supported)，链 `eip155:84532`，USDC 合约 `0x036CbD53842c5426634e7929541eC2318f3dCF7e`。只使用全新测试地址和无价值测试币。付款账户可通过 [Circle 测试水龙头](https://faucet.circle.com/) 领取测试 USDC。无须向服务端交付付款密钥。

**以下前两种入口择一。每个新案件或新单均可能实际转出 0.01 测试 USDC。** 日常回归不调用这两个命令。

```sh
npm run commerce -- agent CASE-EXAMPLE rillo tmp/received-case
npm run commerce -- pay-order <工作台已确认的x402订单号> tmp/received-case
```

Agent 通过 HTTP 询价、验商家签名并确认。付款子进程核对已接受的原单、商家地址、测试资产、单价、商品、机构和签名人，再通过官方 SDK 生成代币授权。另签一份绑定完整报价与该次付款序号的采购授权。本机演示使用同一操作系统用户的独立进程，正式运行需将签名策略与凭据隔离到独立金库。只把结算所需的支付字段交给结算服务，不提交案件、报告、观察地址、机构凭据或第二份采购授权。

| 本地接口 | 行为 |
|---|---|
| `GET /api/commerce` | 仅返回当前机构及角色的数据，`nextOffset` 用于下一页。`GET /api/commerce/ready` 检查数据库可达 |
| `POST /api/commerce/quotes` | 传 `caseId, requestId, sku, rail`。同机构、案件与请求号复用原单，改变商品或结算方式返回 409。商品为 `rillo` 或 `guardian`，通道为 `invoice`、`direct` 或 `x402` |
| `POST /api/commerce/orders/{id}/accept`、`cancel`、`status` | 确认、取消报价或查询。只有原采购授权能读回完整报价 |
| `…/pay`、`…/sync` | 按 [HTTP 402](https://docs.x402.org/core-concepts/http-402) 接收 PAYMENT-REQUIRED。付款端提交 PAYMENT-SIGNATURE 与 RP-Order-Signature。核实后返回 PAYMENT-RESPONSE，202 表示待核对。sync 仅查原单 |
| `…/pickup`、`…/ack` | 复核所购版本和授权后重复取件，签收请求携带 `receiptDigest`。确认收件与机构是否采用报告分开记录 |

Agent 请求使用当前机构的 Bearer 授权，浏览器用同源会话。POST 均为 JSON，空操作传 `{}`。订单级签付是本项目对标准支付的附加要求，通用 x402 客户端还需接入机构授权。报价最长 15 分钟，短于文件和采购授权的有效期，代币授权为 120 秒。

## 恢复与独立核验

```sh
npm run commerce -- resume tmp/rp25/purchase-CASE-EXAMPLE-rillo.json tmp/recovered
npm run commerce -- verify tmp/recovered tmp/rp25/purchase-CASE-EXAMPLE-rillo.json
npm run commerce -- recheck tmp/recovered tmp/rp25/purchase-CASE-EXAMPLE-rillo.json
```

`resume` 只查账和重取，不询价、不签付。工作台订单对应的本地报价为 `purchase-<订单号>.json`。取件后，Agent 对照保留的报价和独立配置的商家地址核验 HTML、PDF、manifest.json、report.json，再保存 quote.json 与 payment.json，落盘成功才签收。已存在但内容不同的文件拒绝覆盖。`verify` 离线验证报价、交付签名、报告签名、时效和版次。浏览器下载的三件套也可核验；若省略独立报价，仅能验证商家签名和包内一致性。`recheck` 额外查 Base Sepolia 转账，须有 payment.json。`currentStatus=unverified` 时仍需另查报告是否被撤回或更正。

## 可用性与边界

- `src/commerce/schema.sql` 保存报价、报告字节、账本和审计。机构行锁约束预算，订单行锁和唯一索引约束记账，授权序号与链上输出分别唯一。目录换版不改变已购文件。已撤回、过期或退款的版本禁止再次交付。
- 服务实例共用 PostgreSQL，分开记账、取件与签收。支付调用前先提交待核状态，外部调用期间不占数据库事务。进程退出后其他实例可用短租约接管任务，按原交易号或授权序号查回执。只认成功且区块仍匹配、至少两次确认、唯一授权与唯一代币转账的回执。深度重组与长期结算异常需人工处理。
- 同一订单结算不明期间不会重发。只有已最终确定的区块时间超过授权有效期，且链上明确未使用授权，才结束无交易号的未付尝试。有交易号但证据冲突时维持待核，不给第二次扣款机会。
- 每实例默认 8 个数据库连接、64 个在途请求、每页 100 单、每轮至多 4 个对账任务。报告字节按摘要复用并与列表查询分离。可增加独立服务进程。上线前还需数据库热备与恢复演练、支付节点冗余、签名托管、外部身份接入、加密传输和压力测量。本地验证不代表跨可用区容灾或吞吐承诺。
- `npm run verify:commerce` 只操作独立测试 schema，支付服务和链响应由本地模拟。`npm run verify:commerce:ui -- <已购案件号>` 走查三个角色和两种视口，重复取件会产生审计事件。`npm run verify:product -- --chain --commerce` 记录总回归。公网上链结果须另行核对，严禁将付款授权、密钥、会话或一次性登录链接写入验收日志。
