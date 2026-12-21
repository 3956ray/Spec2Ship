# P3 · EVM 报告存证

## Sub-features
比较 B 执行前后的报告。复算报告文件的摘要，核对登记版本、发行者及事件。分别查看本地测试和公开测试网的核验状态。

## How to get to it (user POV)
在仓库根目录运行 npm run evm:demo，打开命令输出的 index.html。

## Driving it with the CLI
运行 npm run evm:demo，再运行 npm run evm:probe。前者应显示 C 实际增收、B 完成一次、两个版本摘要均匹配；后者应返回真实链 ID 400，以及公开节点在模拟中登记并读回的摘要。

## Gotchas
前者使用隔离的本地链和模拟身份绑定。后者采用只读 eth_call；调用结束后模拟状态丢弃。完整性的验证与基础材料的真实性分别核对。
