# P27 监测容灾

用两个连接池竞争任务，模拟持有租约的进程退出、过期接管和旧结果回写。核对重试、暂停、超时、撤销和原子提交。区分进程恢复、数据库恢复与多可用区演练。

执行 `npm run verify:monitor`。参照[运行手册](../../../../docs/risk-passport/monitoring.md)单独运行 `npm run monitor:live`，记录区块区间、结果、未测范围。禁止触碰真实订单或广播交易。
