# P40 · 借贷查询和机构签收

[示例合约](../../../../contracts/LendingFeed.sol) · [只读验证](../../../../scripts/feed/verify.mjs) · [签收客户端](../../../../scripts/feed/agent.mjs)

1. 运行 `npm run feed:verify`。用公开节点验证部署输入、代码、签发人、原始 ME Hub 记录、两个版本的摘要、签名通知与签收回执。第一版仅历史可见，第二版在发布区块验证通过但低于 90。旧摘要不再有效。将当前查询与历史分列。公网不可用时记待验。
2. 用 Chrome 运行 `node scripts/feed/browser.mjs`。检查 1440 和 390 像素首页入口、公开报告标签和历史顺序。模拟 503 后不得继续显示当前分，已载历史应保留。
3. 本地 `npm run verify:feed` 检查越权与重复确认。线上机构使用有效 Harbor-Lab 会话，单独运行 `node scripts/feed/agent.mjs --wait` 会实际确认该组织未读公开报告消息。独立检查无需签收或接触密钥。示例合约不会放款。
