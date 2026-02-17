# 中国城市/机场三字码参考（browser-cli）

## 用途
- 为 `browser-cli` skill 提供城市码静态参考。
- 为 CLI 子命令 `browser-cli flight code/url/query` 提供本地映射数据。
- 数据完全本地化，不依赖在线 API。

## 文件
- 机器可读：`browser-cli/references/city-codes.cn.json`
- 人类可读：`browser-cli/references/city-codes.cn.md`
- CLI 运行时副本：`cli-tools/src/browser-cli/data/city-codes.cn.json`

## 数据结构（JSON）
顶层字段：
- `version`: 数据版本
- `source`: 生成时使用的公开机场基础数据来源
- `scope`: 过滤范围
- `total_records`: 记录条数
- `records`: 机场/城市码条目数组

`records` 条目字段：
- `iata`: 三字码
- `city_zh`: 中文城市名（可空）
- `city_en`: 英文城市名（可空）
- `airport_en`: 英文机场名
- `aliases`: 可用于匹配的别名数组（含 iata、小写英文、部分中文）

## 常用城市速查
- 北京：`BJS`（城市码），`PEK`（首都），`PKX`（大兴）
- 上海：`SHA`（城市码），`PVG`（浦东），`SHA`（虹桥）
- 广州：`CAN`
- 深圳：`SZX`
- 杭州：`HGH`
- 南京：`NKG`
- 武汉：`WUH`
- 成都：`CTU`（城市码），`TFU`（天府）
- 重庆：`CKG`
- 西安：`XIY`
- 银川：`INC`

## 维护说明
- 原则：谨慎更新。除新增机场、别名修正、错码修复外不做结构性变更。
- 更新时必须同时更新两个 JSON：
  - `browser-cli/references/city-codes.cn.json`
  - `cli-tools/src/browser-cli/data/city-codes.cn.json`
- 如需补充中文别名，优先追加到对应条目的 `aliases`，避免改动已有字段语义。
