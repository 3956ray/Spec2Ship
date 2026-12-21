# P44 · 按需订阅和恢复

按[集成指南](../../../../docs/risk-passport/assessments.md)先运行 `npm run verify:assessment`，再以 `npm run assessment:verify` 只读检查链上凭据。公网或归档不可用时注明缺项，禁止重发交易。

核对第二笔 Paid 与 Monitoring。到期应为订阅交易时间加 86400 秒。首次订阅回调不能再扣费。检查下一次成功扫描的高度和时间。没有新行为时分数可不变。并发与回执丢失测试应只记录一个版本。取消、到期与失效不得重复扣费。严格区分订阅期限和实测时长。

仅在订阅有效期间用 `npm run assessment:verify -- --live` 比较最近五分钟内成功的服务扫描和链上状态。订阅过期后只做历史回放。另运行 `node scripts/assessment/recovery.mjs`，离线模拟 503 后恢复、409 状态切换和撤权退款。重试不得自动读取私有报告。
