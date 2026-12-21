# P37 · Risk Passport Registry 与借贷示例

[英文接入说明](../../../../docs/risk-passport/registry.md) · [公开凭据](../../../../web/registry-evidence.json) · [合约](../../../../contracts/RiskPassportRegistry.sol) · [借贷示例](../../../../contracts/LendingProtocolDemo.sol)

## 本地验收

从仓库根目录运行 `npm ci`，使用 Node 24 和 Anvil。运行 `npm run verify:registry`，确认无跳过。总验收的 `npm run verify:product -- --chain --commerce` 需要独立测试库。查看 P37-local.log。默认 npm test 跳过临时链用例。

检查网络、签发人、主体授权、版本与摘要、过期、90 分边界、双方撤销权和撤销后拒绝再发布。确认并发访问共享读取，超时、RPC 出错或旧快照返回 503。不得给停用的版本显示零分。

## 公网只读验收

1. 运行 `npm run registry:verify`。须在 ME EVM 400 独立比对部署输入、运行时代码、模型和签发人，重算两份合成摘要，检查授权、区块和 Hub 索引。两次部署、三次变更、三次借贷判断共八笔，均成功且不重复。验收无需签名、付款或重新部署。节点不可用时标待验。
2. 查看三次 Checked。v1 为 88.2，未达 90。v2 为 94.1，达标。撤销后 v2 摘要不变，verify 为 false，判断为 Unavailable。查询必须带区块高度。旧事件仅供查看当时的结果。
3. 用 Chrome 运行 `node scripts/registry/browser.mjs https://spec2ship-passport-m85o.onrender.com`，或启动 `node web/serve.mjs 4187` 后省略网址。桌面和 390px 均须能从英文首页进入、查看八条交易链接和撤销状态。模拟服务不可用后实时结果消失，历史保留。
4. 交付检查英文 PDF 与三至五分钟英文视频。区分原单与合成测试地址，禁止暗示第三方评分已公开、真实放贷或生产授信。验收只存公开摘要、链接与检查结果，排除签名材料、账户和内部登录资料。
