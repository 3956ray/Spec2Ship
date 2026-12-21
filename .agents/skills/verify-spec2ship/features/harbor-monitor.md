# P34 云端监测

1. 按[部署说明](../../../../deploy/harbor/README.md)核对源站、授权截止时间、脚本和定时规则。不要在报告中记录签名密钥、机构授权或凭证。
2. 使用独立本机数据库运行 `RP_COMMERCE_TEST=1 node --test tests/commerce-observe.test.mjs tests/monitor.test.mjs`。核对签名与分钟、重复触发、重试、暂停、独立进度、补查上限与事务回滚。
3. 读取 [公开进度](https://spec2ship-passport-m85o.onrender.com/api/monitor/health)，隔两轮再读。记录两个协议的高度与时间。补查阶段显示 catching-up，五分钟没有成功检查应标示过时。公开输出不得包含机构标识或采购地址。
4. 用原始订单的 `node deploy/harbor/buyer.mjs current ORDER_ID` 查看独立验签结果。仅公开进度正常不足以证明机构已启用。确认重启后进度前进、未重置基线。
5. 有自然变化时对照新增交易、前后分数和签名通知。无变化列为未触发。Guardian 不产生综合分。公开检查不产生订单、收费或验收通知。
