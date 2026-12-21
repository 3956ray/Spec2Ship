# Risk Passport 2.2　地址行为评估与 Agent 见证

> [2.4 四维评分与场景核对](protocol.md) · 协议地址用四维行为分。指定请求只核对场景。外部登记不能替代本页的独立见证。

钱包、协议和机构可按同类操作查看一个地址的链上结果，再从中单独核对有授权和逐笔见证的 Agent 操作。每次出具一份指定地址报告，交付可离线检索的 HTML 与同版 PDF。JSON 是从电子版导出的分析材料。工作台与核验清单留给经办方。

<a id="score"></a>

## 如何读地址执行分

这是 Spec2Ship 自定的试行指标 rp-execution/2，衡量观察期内已判定主动交易的成功比例。按交易哈希去重。同笔主动消息结果须一致，待核或冲突交易单列。被动参与不计。金额、输出数、手续费及身份标签不增加权重。各动作组仍以消息统计。

**分数 = 100 × 成功交易笔数 ÷（成功交易笔数 + 失败交易笔数）**，保留一位小数并向下截断。分母为零不评分。1–9 笔只展示样本分。至少 10 笔时按原始比例分档，A 为 95 分及以上，B 为 80 至不足 95 分，C 为低于 80 分。等级直接显示 A、B 或 C。索引缺口、待核主动交易及未定角色单独列出。等级仅适用于本报告范围。门槛参考项目旧委托模型的分档习惯，属于产品假设，未做违约数据校准。

在护照卡点「如何评分」，可按成功、失败或待核进入证据。点击筛选不改变分数。逐个 Agent 仅统计该 Agent 获见证的主动记录，未提供证明没有 Agent 得分。旧版报告保持原样。评分无法证明地址控制人、资金安全、业务履约或偿还能力。不同任务难度和重复低价值交易都会影响比例，请结合类别、金额和缺口解读。

## 三分钟试用

项目根目录，Node 24，第一次执行 `npm ci`。需 Chrome 或设置 CHROME_BINARY。仅生成本机试阅件，无需连接钱包。

```sh
npm run workbench -- 4833
```

1. 打开[工作台](http://127.0.0.1:4833/activity.html)，点「查看合成演练」。程序以临时密钥生成一对演示文件，私钥不落盘。页面可打开配套 PDF。
2. 打开「行为评估」，先看整个地址，再选择 Agent 归因。合成案例的 11 条消息里有 9 条被动收款、1 条委托质押和 1 条合约调用。仅调用有双方证明。点击这一组进入 T11，清空恢复全部。范围与核验可对照原 PDF。
3. 查真实地址时，用 `SPEC2SHIP_ME_NODE="$ME_PRIMARY" npm run workbench -- 4833` 启动，ME_PRIMARY 为已核准的 ME Hub REST 节点。默认检索历史索引至固定快照，日期按 UTC。按[动态交付指南](delivery.md)生成试阅。公开数据只生成地址评估，不会自动认定 Agent。
4. 「导出评估 JSON」保存整份报告分析，筛选不改总量。报告签名覆盖冻结数据及 PDF。接收方另核 HTML 全文件摘要、签发地址、版本、时间与状态。导出的 JSON 本身没有独立签名。

## 机构复算与接入

```sh
# 以一个新目录生成独立的合成案例，含测试用公开签名地址和声明
node scripts/delivery/agent-example.mjs tmp/p12-example
D=tmp/p12-example
# 仅限本机演练。真实部署必须从自己的信任配置读取两个外部公钥地址
export SPEC2SHIP_AUTHORITY=$(node -p "require('./$D/pins.json').authority")
export SPEC2SHIP_WITNESS=$(node -p "require('./$D/pins.json').witness")
npm run deliver -- check --pair "$D/客户交付" --trust "$D/trust.json"
node scripts/assess.mjs --pair "$D/客户交付" --trust "$D/trust.json" > "$D/assessment.json"
unset SPEC2SHIP_AUTHORITY SPEC2SHIP_WITNESS
```

对已有 S1 地址报告运行同一 assess 命令，传入该报告目录和独立取得的信任清单。可选 `--proof proof.json` 追加核验，`--out 新目录` 生成新编号的本地试阅件。只使用原件携带的第一来源，保留原来件，原签发方及第二来源审核不会自动延续。命令行输出标识源回执摘要。原报告已过期会拒绝。离线无法排除事后撤销，需查看原始版本库。

对新快照，`deliver demo` 与 `prepare` 可显式提供 `--proof`。全程须配置两方公开地址，包括 approve、issue、restore 与 check。精确证据摘要随采集内容变动，不能跨快照套用。机构试点须另走 P11 审批。仅在允许收件人读取全部证明时使用，证明会嵌入 HTML。只用不含个人信息的 Agent 代号，切勿填写私钥、客户指令、联系人。

## 数据结构和判定

- `src/passport/assessment.mjs` 以网络、地址、交易哈希和消息序号定位。角色白名单限定主动操作。付款兼收款按一条主动消息处理。被动参与、未知角色不进入主动分母。每类按角色、动作和消息类型分组，返回 confirmed、failed、unknown、denominator 和 rate。分母为零时 rate 为 null。失败表示已确认的链上失败，不能推断违约。
- `proof.json` 为 evidenceSha256、asOf、grants 和 signature。授权方用 ethers signMessage 对 grantText 所定义的 UTF-8 字符串签名，绑定网络、地址、Agent、消息类型、角色、起止高度及 revokedAt。两端包含，撤销当块即失效。无撤销显式传 null。
- 独立见证方对 witnessText 签名，绑定整个授权列表及授权签名、证据摘要、快照高度和操作列表。每条操作精确绑定 height、txHash、messageIndex、payloadSha256。签名使用 EIP-191，与报告 EIP-712 分开。两方必须来自外部固定的不同地址。示例生成器演示精确字段与编码。
- 错误签名、错误网络、证明快照不符或指向不存在的消息时拒绝该证明包。重复声明拒绝归因。覆盖有缺口时保留地址事实，所有主动操作暂停归因。待核、被动、角色不符或越权均保留具体排除原因。没有证明时照常生成地址报告。未提供的证明无法靠地址历史补出。
- `scripts/delivery/freeze.mjs` 将规则、完整证明和结果一并纳入冻结对象。接收端按外部固定公钥重新计算并比对，不依赖页面显示。HTML 内的 PDF 核对不替代接收端。签名只能验证声明来自指定密钥。机构仍需审查运营方权限、见证方独立性、完整撤销记录及真实控制关系。

## 交付状态

[验收功能页](../../.agents/skills/verify-spec2ship/features/agent-assessment.md) · [产品需求](PRD.md) · [架构](architecture.md)。仅本机试阅和受控演练。未接入真实 Agent 见证服务，未发布主网凭证，未提供信用等级、自动授信或履约判定。
