# P31 · 双语协议报告

机构人员可打开英文提交入口，也可以在内部工作台切换导出语言。只覆盖 Rillo 地址行为与 ME Guardian 付款场景。本页沿用 [P17](behavior-score.md) 的证据、权重和样本条件。

## 重现

1. Node 24 执行 `npm run verify:protocol`，确认 P31 包含四种快照、分档边界、历史规则、双语缓存和配对错误。`npm run verify:product` 将单项结果保存在 P31.log。
2. 安装本机 Chrome 后运行 `npm run reports:package -- --out tmp/report-example`。每次用新目录。默认离线回放固定样本。可附 `--input PATH`，读取该目录的 rillo.json 和 guardian.json 两份原始协议输入，先独立核实来源及角色。测试网报告只用本地试阅签名。
3. 用 `npm start -- 4836` 打开 [协议工作台](http://127.0.0.1:4836/protocol.html)。依次选取借款和付款样本，导出 English 和中文，切换语言后旧文件链接清空。核对每对下载文件的语言、名称和签名。单份英文报告另可用 `npm run protocol -- --sample agent --lang en --out tmp/one-report`。
4. 打开 `tmp/report-example/en/index.html`。确认四个相对链接可用。英文包只含入口、两份网页及配套 PDF。中文文件在 zh-CN，内部清单在 verification。按独立保存的信任清单执行 `npm run deliver -- check --pair tmp/report-example/en --name rillo --trust tmp/report-example/verification/en-rillo.trust.json`，换 guardian 和 zh-CN 重复。signedFiles 应为 match。不要将签名匹配当成已查询在线撤销状态。

5. 仅在本机生成的上述测试包上运行 `npm run verify:reports -- tmp/report-example`。使用本机 Chrome 或配置 `CHROME_BINARY`。离线脚本检查页签、颜色、首行表头断词、页脚间距、错误语言和签名错配，实图保存至新建的 `tmp/report-audit-*`。另行逐页打开输出 PDF 确认最终排版。

## 独立检查

- 评分卡左侧只显示蓝色 B，右侧显示 88.2%，同一行两端对齐。下方保留三个类别和 85% 权重说明。中英文网页、PDF 和工作台均不额外显示评分标题或满分分母。切换到未评级样本后应恢复标题，保留原有结果。
- 390 与 1440 像素切换四个页签，打开交易详情、原始记录与验证区，检查筛选、无匹配、重置、T09 定位。英文界面和所有 PDF 正文均使用英文，机器原始证据不改写。查看打印页码、首尾交易、文字换行及页脚，不允许漏行或横向溢出。
- Rillo 计分方式只给通用公式。A ≥ 95、B ≥ 80、C ≥ 70、D ≥ 60、F < 60，从高到低首次匹配，五色和字母并用。借款样本为 88.2 分 B 级。管理及维护样本无综合等级。先前 rp-behavior/1 签发件按原版本复算。
- Guardian 所选三笔仅呈现 3/3，付款一次、拦截两次。T02 收款人不符。T03 区分提交与签名时间。不得显示分数或评级图例。
- 选择配套 PDF 应通过。换语言、换协议或在内存改动一个字节必须失败。保持原文件不变。记录快照来源与本轮未测范围。
