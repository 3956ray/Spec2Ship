# P41 · 识别机构与调用者

按[集成指南](../../../../docs/risk-passport/assessments.md)先运行 `npm run verify:assessment`，再以 `npm run assessment:verify` 只读检查链上凭据。公网或归档不可用时注明缺项，禁止重发交易。

对照 InstitutionRegistry 的 Mandated 与付款方签发的 AgentChanged。确认机构标识、消费合约、付款方、期限与授权代次均一致。测试无授权和超预算调用失败。撤权后旧结果及委托不能通过重新授权恢复。钱包控制权和机构实名审核分别记录。
