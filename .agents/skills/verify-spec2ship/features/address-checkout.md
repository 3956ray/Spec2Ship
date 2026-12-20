# P33 指定范围采购、签发与交付

[英文接口和运行手册](../../../../docs/risk-passport/institutional-checkout.md) · [P18](orders.md) · [P19](reconciliation.md) · [P20](fulfillment.md) · [P21](x402.md)

在已启动 PostgreSQL 的环境运行 `npm run verify:checkout`。独立核对 `npm run verify:product -- --chain --commerce` 的 P32.log、P33.log、P32-browser.log 与回归日志。

- 同时查两个 Rillo 地址。原地址与返回主体、签名报价、原单、报告 JSON、HTML 与 PDF 一一对应，公共目录不变。指定 Guardian 请求集必须逐一吻合。拒绝错误校验码、重复哈希、跨协议选择和不完整证据。
- 另一采购授权不得消费该次查询。过期拒绝报价，同请求并发或切换连接池只保留一单。再次查询同一案件相同范围不能重复承诺预算。旧四字段报价保留给目录。
- direct 未对账不可取，月结区分应收与已付。x402 未批准时零次结算，按原单恢复时模拟结算调用总计一次。下载原始报价并独立留存。付款授权、查询、文件、签发或签收凭证错配必须失败。
- 首次有权取件后，数据库签发记录只增一条。重复取件复用同证书。独立验签后才确认签收。拒绝退款或停用原件。财务不得取得报告。
- `RP_SEARCH_LIVE=1 npm run verify:checkout` 读取测试网 Rillo。它使用真实 SDK、本地签发、隔离库和模拟结算。真实付款须另有转账证据。禁止为验收重复付款。多机房与生产签发不在该测试覆盖范围内。

## HARBOR 托管演示验收

- **部署与会话**。按[运行说明](../../../../deploy/harbor/README.md)使用隔离本机库运行 `RP_COMMERCE_TEST=1 node --test tests/commerce-harbor.test.mjs`。确认机构签名限时、限站点、限授权，重复使用只通过一次。核查公开首页、两套示例、机构页与就绪探针可访问，匿名请求 `/api/commerce` 应返回 401。
- **已发生的测试网订单**。按[本次订单](../../../../submission/hosted-me.json)和 [ME 结算步骤](hosted-me.md)核对 ME Hub 地址、截止高度、订单、EVM 网络、代币、金额、交易、日志序号和双方余额。[历史订单](../../../../submission/testnet.json)的 Base Sepolia 记录只用于旧版回归。付款证明只能说明报告费用已支付。原件核对需要留存的报价、签发清单和文件，不能拿公开样例替代。复验不重复支付。
- **展示材料**。核对[英文交付](../../../../submission/README.md)的运行版本、项目与 ME 证据，视频时长 3–5 分钟，有英文旁白或字幕。逐段对照视频、字幕、PDF 和下载链接，确保以同一笔原单说明查询、报价、结算、签发与再次取件，单列 Guardian 示例。确认源码提交和部署版本，核实匿名访问。报名 ID、机构取件包及任意登录信息不得进入公开版。
