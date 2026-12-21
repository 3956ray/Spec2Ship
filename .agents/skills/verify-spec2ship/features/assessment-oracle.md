# P42 · 借贷协议第一次请求

按[集成指南](../../../../docs/risk-passport/assessments.md)先运行 `npm run verify:assessment`，再以 `npm run assessment:verify` 只读检查链上凭据。公网或归档不可用时注明缺项，禁止重发交易。

对照 Requested 和第一次 Paid。初始版本为零，只能等待，检查托管款 10000 最小单位。逐项核对首个 Delivered 与 Received 的编号、版本、摘要、门槛。用本地链检查错误回调、重复票据、超时退款、撤权退款和重复退款。链上只读查询不能触发收费。
