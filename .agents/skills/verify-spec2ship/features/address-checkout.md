# P33 指定范围采购、签发与交付

[英文接口和运行手册](../../../../docs/risk-passport/institutional-checkout.md) · [P18](orders.md) · [P19](reconciliation.md) · [P20](fulfillment.md) · [P21](x402.md)

在已启动 PostgreSQL 的环境运行 `npm run verify:checkout`。独立核对 `npm run verify:product -- --chain --commerce` 的 P32.log、P33.log、P32-browser.log 与回归日志。

- 同时查两个 Rillo 地址。原地址与返回主体、签名报价、原单、报告 JSON、HTML 与 PDF 一一对应，公共目录不变。指定 Guardian 请求集必须逐一吻合。拒绝错误校验码、重复哈希、跨协议选择和不完整证据。
- 另一采购授权不得消费该次查询。过期拒绝报价，同请求并发或切换连接池只保留一单。再次查询同一案件相同范围不能重复承诺预算。旧四字段报价保留给目录。
- direct 未对账不可取，月结区分应收与已付。x402 未批准时零次结算，按原单恢复时模拟结算调用总计一次。下载原始报价并独立留存。付款授权、查询、文件、签发或签收凭证错配必须失败。
- 首次有权取件后，数据库签发记录只增一条。重复取件复用同证书。独立验签后才确认签收。拒绝退款或停用原件。财务不得取得报告。
- `RP_SEARCH_LIVE=1 npm run verify:checkout` 读取测试网 Rillo。它使用真实 SDK、本地签发、隔离库和模拟结算。真实付款须另有转账证据。禁止为验收重复付款。多机房与生产签发不在该测试覆盖范围内。
