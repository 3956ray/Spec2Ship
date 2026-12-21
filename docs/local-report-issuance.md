# 本地机构试点 · 报告签发和验收

从 Spec2Ship 项目根目录使用 Node 24 运行。输入是已审核的报告 JSON；机构需要 PDF 时，提供从同一份内容导出的 PDF。系统对两份交付文件分别计算摘要。签发员负责审阅 PDF 与 JSON 的业务表述，接收方可独立核对收到的字节。全部命令在本机执行，无需链节点。

## 验收已交付的文件

从试点协议或签发管理员处独立取得受信签发者的公开地址。将版本目录中的 `report.json`、`receipt.json` 和清单指定的可选 `report.pdf` 放在一起，执行以下命令：

```sh
node scripts/issuance.ts verify --bundle "$BUNDLE_DIR" --issuer "$TRUSTED_ISSUER" --registry "$REGISTRY_DIR"
```

`REGISTRY_DIR` 应指向签发管理员维护的本机权威登记目录，对审核员只读。输出包含签发者、文件摘要清单的签名校验结果、版本和检查时的状态。撤销影响整个报告编号，更正仅取代以前的版本。命令退出码 0 表示已签发或当前可用，2 表示文件验签通过但版本过期、撤销、已被取代或状态待核，1 表示提交被拒绝、文件不匹配、签名不受信或命令失败。

只核对下载文件时可以省略 `--registry`，签名和文件仍会接受校验，当前状态显示 `unverified`。便携浏览器接口 `verifyPortableReport` 可用有序的签名历史核查截至快照的生命周期状态。拿到的历史可能缺少之后的更正或撤销，界面应同时显示最后一条记录的签署时刻和“当前状态待核”。从过时备份恢复本地登记库前先和独立备份的最新签名记录核对，再作为当前权威状态源使用。

## 签一个历史样本

以下示例只需一个新建的本机目录。命令在内存生成一次性签发者，输出公开地址、目录和版本。样本带签名用途 `local-demo`；进程结束后释放这次的签名密钥。

```sh
node scripts/issuance.ts demo --registry "$DEMO_DIR" --id beta-transfer-01 \
  --report web/resources/beta-executor-passport.json
```

交付文件在 `$DEMO_DIR/beta-transfer-01/1/`。归档文件的观测网络是 ME Beta，截止高度为 5,488,828。签发时间和观测截止时间分别记录。原始数据中的 `id` 或 `reportId` 字段若存在，必须与这次使用的报告编号相同。

## 机构试点的更正和撤销

单机构本机试点使用专用 EOA，由操作员通过受保护的环境注入 `SPEC2SHIP_PILOT_SIGNING_KEY`。声明试点签发者公钥后再分发报告；不要把密钥写入命令参数或代码。受信机构及主体映射由审核人核验。这一版使用离线 EIP-712 域，合约账户、生产密钥托管、多人批准及网络状态服务属于其他部署能力。

```sh
node scripts/issuance.ts issue --registry "$REGISTRY_DIR" --id treasury-01 \
  --report reviewed.json --pdf reviewed.pdf --expires-at 2027-01-31T23:59:59+08:00
node scripts/issuance.ts correct --registry "$REGISTRY_DIR" --id treasury-01 \
  --expected 1 --reason '收到委托方确认的原始指令' --report corrected.json --pdf corrected.pdf
node scripts/issuance.ts revoke --registry "$REGISTRY_DIR" --id treasury-01 \
  --expected 2 --reason '原始数据提供方撤回证明'
```

首次签发与更正可指定 ISO 格式到期时间，缺省为签发后 30 天。更正需保持签发者、主体、主体类型和观测网络一致。每次操作生成下一个版本并签入上一版摘要。相同预期版本的并发操作最多有一个被接受；重试前检查登记库的当前版本。已撤销报告保留全部历史，后续重新评估需要新的报告编号。该目录包含报告原文，应按客户资料的授权范围配置文件系统访问和备份。

## 检查

```sh
node --test tests/issuance.test.ts
```

覆盖已有 Beta 报告、备用签发者、篡改文件、错误主体和报告编号、到期、完整版本链、撤销及同时出版同一版本。使用本地快照验签时，独立显示签名完整性和当前可用状态。
