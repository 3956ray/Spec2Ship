# S1 指定地址动态交付｜本地试点

> [2.4 四维评分与场景核对](protocol.md) · 从协议工作台或 `npm run protocol` 生成本地试阅双文件。客户只收 HTML 与 PDF，内部另留核验清单。以下为通用地址报告流程。

> [2.2 地址执行分与 Agent 见证](assessment.md) · `npm run workbench -- 4833` → [本机工作台](http://127.0.0.1:4833/activity.html) → 查看合成演练。

[需求基线](PRD.md) · [验证表](verification.md) · [P11](../../.agents/skills/verify-spec2ship/features/dynamic-pair.md) · [本地版本库](../local-report-issuance.md)

## 先试工作台

项目根目录运行。需 Node 24、npm ci、Chrome 或 Chromium，非默认位置通过 CHROME_BINARY 指定。ME_PRIMARY 填经批准的 ME Hub Cosmos REST 根地址。请勿向未经认证的公共节点发送敏感查询。

```sh
SPEC2SHIP_ME_NODE="$ME_PRIMARY" node web/serve.mjs 4831
```

1. 打开[地址行为查询](http://127.0.0.1:4831/activity.html)。只填地址查询历史，日期仅在需要时指定。可用公开地址 me1wk22ffya5nzt49am6we2zmrsrxu7425cuquf48，选择连续区块，起止均填 14268260。
2. 查完先核对地址和缺口。点击「生成试阅 HTML 与 PDF」，下载两个原名文件至同一文件夹。不要与其他版次混放。另存内部核验清单 trust.json，独立传给审核人。收件人只拿 HTML、PDF。试阅签名来自一次性本地密钥，不代表机构。
3. 打开电子版，点击资金收付，在逐笔证据搜索 #299。应看到单条批量消息中的第 299 号输出。清空后可按 50 个输出一页翻看。范围与核验支持原 PDF 核对及证据导出。验签通过后仍要核对时效和当前版本。
4. 服务仅保留最近一个实时查询快照，10 分钟到期，同一快照重复生成复用原件。示范按钮、超过 24 MB 原始证据或 10,000 条消息不会提供在线生成，请用 CLI。服务重启后旧令牌失效。工作台只开放试阅，不能提交机构签发请求或密钥。

## 命令行试阅与核验

```sh
export SPEC2SHIP_ME_NODE="$ME_PRIMARY"
ADDR=me1rn3tlp4zgsj6qg6h6vsf3afw695z3wyudyn9yp
npm run deliver -- demo --address "$ADDR" --out tmp/demo-01 --cache tmp/check-01
npm run deliver -- check --pair tmp/demo-01/release/客户交付 --trust tmp/demo-01/release/trust.json
```

输出目录必须全新。可加 --from-date YYYY-MM-DD 和 --through-date YYYY-MM-DD，或 --from H --through H。需要新快照时换缓存目录或省略 --cache。中断后以原缓存和新输出目录续跑，同源、地址及范围核对原高度和哈希后复用固定高度成功响应，索引页始终重查。缓存含原始交易，只在本机受保护位置保存，用毕按约清理。

如已取得另一运营方的归档端点，设置 SPEC2SHIP_SECONDARY_NODE。逐一比对原采集的实际区块及交易、行为和消息证据。相同来源或冲突终止生成，不可通过删掉冲突来源绕过复核。副源不可达标未完成，机构签发拒绝。单源在两份文件中显式标出，仍需接受范围记录。双来源一致无法证明未命中区块、未发事件或未索引角色的完整性。生产环境另需核准运营方、归档保留范围和节点信任。

## 双人机构试点

签发人与复核人由机构在独立机器或账户操作。钥匙通过各自受保护的环境注入，签发者使用 SPEC2SHIP_PILOT_SIGNING_KEY，复核者使用 SPEC2SHIP_REVIEW_KEY。不得写入命令、聊天、仓库或工作台。ISSUER 与 REVIEWER 使用事先核准的不同公开地址。操作者必须通过独立渠道取得公钥，不能信任来件自报的身份。

```sh
# 经办人采集、生成待审材料。固定范围便于复查
npm run deliver -- prepare --address "$ADDR" --from 14268260 --through 14268260 \
  --issuer "$ISSUER" --id pilot-a01 --out tmp/job01
DRAFT=tmp/job01/review
# 复核人检查 draft.json、preview.html（打印稿）、preview.pdf，独立抽查区块与证据
npm run deliver -- approve --draft "$DRAFT" --accepted-ref "$ACCEPTANCE_REF"
# 签发人核对公钥，使用含 approval.json 的同一份待审目录
npm run deliver -- issue --draft "$DRAFT" --reviewer "$REVIEWER" --registry "$REGISTRY_DIR" --out tmp/issued01
# 收件方从管理方单独取得 trust.json 和只读权威版本库
npm run deliver -- check --pair tmp/issued01/release/客户交付 \
  --trust tmp/issued01/release/trust.json --registry "$REGISTRY_DIR"
```

ACCEPTANCE_REF 是客户接受观察范围、来源及已知缺口的内部工单号。复核人员负责核对原工单。软件要求非空，并用复核签名绑定工单引用、报告、模板和 PDF 摘要，无法替代真实客户确认或组织权限系统。签发人不应直接使用旧版通用签发命令绕开流程。复核记录和待审件由经办人私下留存。客户件不附审批明细。

- **当前状态**　check 验整页 SHA-256、签发者、原始 JSON、PDF、主体、版次和回执摘要。异常退出 1。已过期、尚未生效、已取代、已撤销，或指定的登记库无法核实时退出 2。未指定登记库时退出 0 只说明文件与受信清单相符，状态为 unverified。即使 active 也需人工业务判断。只读 API 见[本地版本库](../local-report-issuance.md)。
- **更正**　使用相同 ID、同一范围、同一签发者和新目录，prepare 添加 --revision 2 --reason '更正说明'，重新复核、签发、核对新旧两组文件。历史索引范围要沿用原快照缓存。变更观察期用新编号。被取代版留档。更正说明会写入签名回执，禁止包含客户隐私。
- **撤销**　执行 node scripts/issuance.ts revoke --registry "$REGISTRY_DIR" --id pilot-a01 --expected 2 --reason '撤销说明'，其中 expected 为当前版次。通知接收人并重查原件，撤销后旧件也不得作为当前版本使用。
- **中断恢复**　若已登记但文件输出失败，使用 npm run deliver -- restore --bundle "$REGISTRY_DIR/pilot-a01/1" --issuer "$ISSUER" --out tmp/restored01。须使用同一版渲染代码并核对独立留存的 HTML 摘要。版本库应备份并防回滚。
- **范围限制**　仅限本地试点。没有商业承诺、生产密钥托管、独立节点认证、在线跨机构撤销通知或正式 SBT。1.4 旧客户件继续用 npm run verify:pair。自动回归运行 npm run verify:product -- --chain，动态交付专项运行 node --test tests/dynamic-pair.test.mjs。
