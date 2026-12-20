# P26 自动重算与通知

使用已购测试单。确认新增还款导致按 P17 重算，Guardian 仅显示付款与拦截。检查新报告、变更签名、原订单、SSE 唤醒、离线补读和已读。无新订单或扣款。财务、其他机构不得获取。

执行 `npm run verify:monitor`。参照[运行手册](../../../../docs/risk-passport/monitoring.md)单独运行 `npm run monitor:live`，记录区块区间、结果、未测范围。禁止触碰真实订单或广播交易。
