# P9 · 接收方独立核验

在仓库根目录运行 `npm run verify:pair`。不运行外来 HTML。预期已固定的演示版整页摘要、内嵌数据签名及 PDF 核对通过，当前版本状态仍待核，不能当成业务批准。

用 `node --test tests/receiver.test.mjs` 验证替换 HTML、错误发行方、错误主体和改动 PDF 均被拒绝。自带的 issuer 不能作为唯一信任来源。生产模式和样本必须分开。见[操作手册](../../../../docs/risk-passport/verification.md)。
