# P38 · 从还款交易到评分登记

[输入与摘要](../../../../src/feed/model.mjs) · [合约](../../../../contracts/RiskPassportFeed.sol) · [接入说明](../../../../docs/risk-passport/feed.md)

在 Node 24 和 Anvil 环境执行 `RP_REGISTRY_LOCAL=1 node --test --test-name-pattern=P38 tests/feed*.test.mjs`。确认固定高度 5792424 和 5792425 的原始 Rillo 数据只新增一条记录，P17 从 85.8 B 变为 88.2 B。检查网络、哈希、借款人、覆盖率和模型。缺资料、没有评级、Guardian 或其他范围不得冒充这个地址的有效数值。

公开测试报告用唯一的 REPORT 标识。个人记录必须由同地址的 ME EVM 钱包调用 enroll，时限最长 28 天，撤回或换授权后旧记录立即失效。验证两种范围无法复用同一摘要。单元测试只在隔离环境中签名。不得代第三方授权。
