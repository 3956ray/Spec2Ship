# 知識庫時間線

只追加，不修改。格式：`## [YYYY-MM-DD] <ingest|query|lint|decision|promote> | <標題>`。
看最近 10 條：`grep "^## \[" knowledge/log.md | tail -10`

## [2026-11-30] ingest | 建立知識庫骨架
Grok Bot 建立 SCHEMA、index、log、glossary、decisions、research、sources、lessons。

## [2026-11-30] decision | ADR-0001〜0004 起草
定位、差異說法、知識庫選型、工具分工，狀態 proposed，待 mang sheng 批准。

## [2026-11-30] ingest | 協作模式調研
X、GitHub 與官方文件，結論見 research/collaboration-patterns.md，來源 S-0001〜S-0018。

## [2026-11-30] promote | LE-001、LE-002 晉升
LE-001 → research-claim-check 技能 + registry 存取日欄；LE-002 → glossary.md。

## [2026-12-10] query | 抵押部位、機構信用與付款履約

重查 Aave、Morpho、Clearpool、Credora、Maple 的公開方法和有日期的市場觀察，見[借貸協議風險方法](research/lending-risk-methods.md)。

## [2026-12-10] decision | 主体、仓位及签发边界

新增[主体与仓位证据规则](research/subject-and-position-evidence.md)，确定注册子地址、资产和债务的适用范围，明确签名报告与可更新凭证的先后顺序。
