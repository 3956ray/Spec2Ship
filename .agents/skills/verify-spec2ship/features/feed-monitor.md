# P39 · 自动重算和链上更新

[调度](../../../../deploy/harbor/observe.mjs) · [重算](../../../../src/feed/source.mjs) · [发布](../../../../src/feed/publish.mjs)

在隔离 PostgreSQL 中设置 RP_DATABASE_URL，先安装 Node 24 依赖与 Anvil，再执行 `npm run verify:feed`。检查发布后丢失响应、多个实例恢复同一待确认交易、等待三个确认、签名通知与重复签收。不得使用线上数据库跑测试。

公网打开 [Live Feed](https://spec2ship-passport-m85o.onrender.com/feed.html) 和 [/api/feed](https://spec2ship-passport-m85o.onrender.com/api/feed)。对照已确认历史的起点和后续观察高度，核实新增还款、评分与摘要。首次补读属于历史追赶，不能作为实时发生的新还款。无变化的刷新不产生分数变动通知。连续性要查调度执行及检查时间，不可凭一张网页断定全天可用。节点落后、原记录缺失或未确认时不可交付新版本。本人授权过期、撤回或无有效监测订单时停止个人发布。
