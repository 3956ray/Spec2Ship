# P32 英文官网与机构工作台

依照[英文运行说明](../../../../docs/risk-passport/institutional-checkout.md)，在仓库根目录运行 `node --test tests/portal.test.mjs` 和 `npm run verify:portal`。后一项需要 PostgreSQL 和 Chrome。测试使用独立临时机构，退出时仅清理自己的测试 schema。检查 `tmp/portal/review-*/result.json` 和对应截图。

1. 运行 `npm start` 打开根路径。官网及两份英语示例均可独立访问，PDF 和 HTML 同版。Rillo 评分左 B 右 88.2%，ME Guardian 不评地址分数。关闭采购服务时应提示本地启动方法。
2. 运行机构服务后用 `npm run commerce -- open buyer en` 进入英语采购。先查看样本和实时选择的区别。更改输入时上一次搜索不能覆盖当前输入，按钮可恢复。确认报价前可取消，不得默认下单。
3. 取件包和已下载的报价分别留存。重新登录 reader 可以取件，finance 不可见目标、下载或付款操作。刷新、筛选和换单不显示另一订单的下载。390 和 1440 像素无整个页面的横向溢出。检查错误、旧版订单标题和角色提示不混用语言。
4. `npm run verify:portal -- --live` 另行只读查询 ME Guardian 测试网。保存查询来源、截止高度、订单、验签及签收结果。月结仍显示待付。对账与故障见 [P33](address-checkout.md)。

## 回归边界

运行不带 `--live` 的浏览器验证，确认三条独立日志。故意延迟第一份报价，切到第二份查询后，案件号和选择仍属于第二份。创建 100 笔后续报价，在第二页取回原报告后仍选中它并保留下载。另一个标签页切换财务角色，旧页请求更多订单时应返回 401 并移除上一身份的订单、账目和下载。
