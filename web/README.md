# Spec2Ship · Risk Passport 本地查询

客户默认入口打开[指定地址的交互报告](client/指定地址风险护照.html)，同目录的 [PDF](client/指定地址风险护照.pdf) 对应同一受评地址与版次。[客户工作台](customer.html)默认打开同一份交互报告。内部案例可用带报告参数的地址访问，例如 `customer.html?report=mainnet-refund`。

历史[主体查询](lookup.html)内置五地址、600 区块的主网资料，另有 Beta 测试网 ME ID 绑定与标注的合成案例。按 Agent、合约或机构查询时，只展示该对象已有的归属证据或补件提示。运行 `node web/sync-lookup.mjs` 从研究快照重新生成查询数据。

## 查询与核验底稿

主网报告分为概览、逐笔证据、审批与补件三个视图。独立的 [Beta 委托付款案例](delegation-case.html) 附 [财务底稿](resources/beta-hub-payment-review.md) 和 [执行人地址报告 JSON](resources/beta-executor-passport.json)。后者由同一套 CLI 核验规则生成。地址查询按 A、B、C 的实际角色关联该案例。查 Agent 或机构时另外核对主体归属。[机构服务及采购对照](institutions.html#compare)

## 原 60 区块复核工作台

面向机构付款运营负责人在授权 **Agent B** 前使用的只读链上行为复核界面，直接接入 Meta Earth 主网（`me-chain`）五地址实测样本（区块 `16,476,994–16,477,053`，共 60 个区块、14 笔命中交易、106 条消息）。

## 打开方式（两种均可）

1. **直接静态打开（零依赖）**：用浏览器直接双击打开 `Spec2Ship/web/index.html`（内置离线数据与纯 JS SHA-256，无 CORS 报错）。
2. **本地 HTTP 启动**：
   ```bash
   node Spec2Ship/web/serve.mjs
   ```
   浏览器访问 `http://127.0.0.1:4173/index.html`。

## 同步主网实测数据

若 `Risk-Passport-研究/ME主网五地址测试/` 下的 `五份Passport.json` 或 `样本.json` 有更新，运行以下命令即可重新同步 `assets/data.js`：

```bash
node Spec2Ship/web/sync-data.mjs
```

## 来源与口径说明

- **数据来源**：`Risk-Passport-研究/ME主网五地址测试/五份Passport.json` 与 `样本.json`。
- **视觉来源**：遵循 Juice-1 Editorial Brief 本地高保真实现（当前环境未登录 Juice-1 MCP，接入后可基于同结构替换设计母版）。
- **ME ID 边界**：仅在有效绑定区间 `[fromHeight, untilHeight)` 内聚合；本页 5 个主网地址按角色独立抽样，彼此未绑定、绝不编造为同一 ME ID。
