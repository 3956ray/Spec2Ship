# Meta Earth EVM 接入

Meta Earth 的架构分为执行、结算、共识和数据可用性等部分。Solidity 面向其 EVM 执行接口；ME ID 与 Cosmos 原生消息仍通过相应接口读取。官方 JS SDK 说明了 EVM 测试网 chain ID 400、JSON-RPC、部署方法与 Paris 兼容的示例字节码。[整体架构](https://docs.mec.me/docs/advanced-developer-topics/overall-architecture/) · [EVM 开发接口](https://docs.mec.me/docs/development-guides/developer-guide/js-sdk/#evm-contract-operations-sdkcontract)

## 链上承诺和可核查的内容

生产候选合约为 [PassportRegistry.sol](../contracts/PassportRegistry.sol)。部署账户成为唯一发行者，每个主体有独立的递增版本。publish 接受主体键、期望的当前版本与新摘要。latest 可读回最新记录，Published 事件可追溯历史。发行者不可更换；正式部署前须确定其账户治理和更换发行者时的迁移方式。合约确认发行账户发布过某一版本；复核原交易、归属和履约需使用报告附带的证据。

主体键包括报告来源网络、主体类别与地址或 ME ID；其哈希只作标识，不能隐藏可枚举的身份。上链前须确定披露范围。报告摘要为导出文件全部原始字节的 Keccak-256，换行、空格或重新序列化均会影响比对。

## 三个运行入口

| 命令 | 输出与可见边界 |
|---|---|
| npm run evm:build | Solidity 0.8.30、Paris 字节码及 ABI，输出 tmp/evm-build/PassportRegistry.json。 |
| npm run evm:demo | 新建隔离的 Anvil 链，部署登记合约与本地专用的一次性付款样本，读取真实 EVM 回执和 C 的区块余额差，登记两版地址报告及一份模拟 ME ID 报告。查验后关闭该节点，报告与回执文件保留。 |
| npm run evm:probe -- /path/to/passport-v2.json | 在公开测试网固定区块执行 eth_call，模拟创建 Registry、提交给定文件摘要并读回第一版。核对 chain ID、版本和摘要。无签名、无广播。省略文件时只测试预定义摘要。 |

Demo 使用一个固定收款方、金额和截止高度的本地付款合约来提供可验证指令，B 调用 execute 即接受并执行指令。其专用解码器匹配合约地址、事件类型、交易发送者及成功回执。任意 ERC-20 合约、任意代理及未提供任务指令的普通转账需要另外的适配与证据。样本原生币和合成绑定都标明来源。

## 持久部署到公开测试网

使用项目授权且有测试币的 ETH 派生账户，配置官方 SDK 的 `network: 'testnet'`、`evmChainId: 400` 与经过核对的 EVM RPC。构建后把 artifact 的 abi、bytecode 与空 constructorArgs 传给 `sdk.contract.deployEvmContract`。记录交易哈希、合约地址、部署区块及 chain ID，核对部署字节码并查询 issuer。后续发布前复算文件摘要、读取 latest 并将其版本作为 expectedVersion；成功后核对 Published 及最新状态。遇到版本冲突先重读并对账。此流程的持久化部署需用该项目自己的发行账户验证。[SDK 部署示例](https://docs.mec.me/docs/development-guides/developer-guide/js-sdk/)

一次生成包含两种环境的结果页可运行 `npm run evm:demo -- --check-testnet`。页面展示同一份地址报告文件在本地登记的第二版与公开节点模拟中的摘要比对结果。
