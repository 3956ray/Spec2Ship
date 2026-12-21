# P43 · 私有结果和验签

按[集成指南](../../../../docs/risk-passport/assessments.md)先运行 `npm run verify:assessment`，再以 `npm run assessment:verify` 只读检查链上凭据。公网或归档不可用时注明缺项，禁止重发交易。

访问 /assessments.html 和 /api/assessments。检查公开输出没有明文目标和精确数值。匿名访问私有接口应为 401。检查买家签名内容与链上版本、时效和摘要，错机构、财务角色、篡改、旧件和撤权都应失败。桌面及手机执行 node scripts/assessment/browser.mjs。无机构访问时独立验收仅声明公开凭据和本地私有路径。
