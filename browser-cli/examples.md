# browser-cli Examples

## 自动登录

```bash
# 启动服务
browser-cli server start

# 打开登录页
browser-cli navigate https://example.com/login

# 等待页面加载
browser-cli wait --selector "#username"

# 填写表单
browser-cli fill "#username" "myuser"
browser-cli fill "#password" "mypassword"

# 点击登录
browser-cli click "#login-btn"

# 等待跳转完成
browser-cli wait --text "Welcome"

# 验证登录成功
browser-cli get-title
```

## 数据抓取

```bash
# 导航到目标页面
browser-cli navigate https://example.com/products

# 获取页面快照（包含元素引用）
browser-cli snapshot > page.json

# 获取特定元素文本
browser-cli get-text ".product-title"

# 获取所有链接数量
browser-cli get-count "a[href]"

# 获取图片 URL
browser-cli get-attr ".product-image" "src"

# 获取元素的完整 HTML
browser-cli get-html ".product-card" --outer
```

## 表单自动化

```bash
# 文本输入
browser-cli fill "#name" "张三"
browser-cli fill "#email" "zhangsan@example.com"
browser-cli fill "#phone" "13800138000"

# 下拉选择
browser-cli select "#country" "CN"
browser-cli select "#city" "beijing"

# 复选框
browser-cli check "#agree-terms"
browser-cli check "#subscribe-newsletter"

# 单选按钮（点击选择）
browser-cli click "#gender-male"

# 提交
browser-cli click "#submit-btn"
# 或使用键盘
browser-cli press Enter
```

## 多标签页操作

```bash
# 列出当前所有标签页
browser-cli tabs

# 打开新标签页
browser-cli new-tab https://google.com

# 再打开一个
browser-cli new-tab https://github.com

# 列出所有标签页（查看索引）
browser-cli tabs

# 切换到第一个标签页
browser-cli tab 0

# 切换到第二个标签页
browser-cli tab 1

# 关闭当前标签页
browser-cli close-tab

# 关闭指定索引的标签页
browser-cli close-tab 2
```

## 页面滚动

```bash
# 向下滚动（默认 500px）
browser-cli scroll down

# 向下滚动 2000px
browser-cli scroll down --amount 2000

# 向上滚动
browser-cli scroll up --amount 1000

# 水平滚动
browser-cli scroll left
browser-cli scroll right --amount 300

# 将特定元素滚动到视图中
browser-cli scroll-into-view "#footer"
browser-cli scroll-into-view ".load-more-btn"
```

## 键盘操作

```bash
# 单键
browser-cli press Enter
browser-cli press Tab
browser-cli press Escape
browser-cli press Backspace

# 组合键
browser-cli press Control+a    # 全选
browser-cli press Control+c    # 复制
browser-cli press Control+v    # 粘贴
browser-cli press Control+z    # 撤销
browser-cli press Shift+Tab    # 反向 Tab

# 方向键
browser-cli press ArrowUp
browser-cli press ArrowDown
browser-cli press ArrowLeft
browser-cli press ArrowRight

# 按住和释放（用于拖拽等场景）
browser-cli keydown Shift
browser-cli click @e5
browser-cli keyup Shift
```

## 等待条件

```bash
# 等待固定时间
browser-cli wait --ms 3000

# 等待元素出现
browser-cli wait --selector ".loading-complete"
browser-cli wait --selector "#data-table"

# 等待文本出现
browser-cli wait --text "加载完成"
browser-cli wait --text "Success"
```

## 元素信息获取

```bash
# 获取页面信息
browser-cli get-title
browser-cli get-url

# 获取元素文本
browser-cli get-text "#message"
browser-cli get-text ".error-text"

# 获取输入框的值
browser-cli get-value "#search-input"
browser-cli get-value "input[name='email']"

# 获取元素属性
browser-cli get-attr "#logo" "src"
browser-cli get-attr ".link" "href"
browser-cli get-attr "#btn" "disabled"

# 获取元素 HTML
browser-cli get-html "#content"           # 内部 HTML
browser-cli get-html "#content" --outer   # 外部 HTML（包含元素本身）

# 获取元素边界框
browser-cli get-box "#target-element"

# 检查元素可见性
browser-cli is-visible "#popup"
browser-cli is-visible ".hidden-content"

# 统计元素数量
browser-cli get-count "li.item"
browser-cli get-count "table tr"
```

## 复杂交互

```bash
# 悬停显示菜单后点击
browser-cli hover "#menu-trigger"
browser-cli wait --ms 500
browser-cli click "#submenu-item"

# 拖拽操作
browser-cli drag "#draggable" "#drop-zone"

# 双击编辑
browser-cli dblclick "#editable-cell"
browser-cli fill "#editable-cell" "新内容"
browser-cli press Enter

# 聚焦后输入
browser-cli focus "#search"
browser-cli type "#search" "搜索关键词"
browser-cli press Enter
```

## 脚本集成示例

### Bash 脚本

```bash
#!/bin/bash

# 确保服务运行
browser-cli server start

# 执行自动化任务
browser-cli navigate https://example.com

# 解析 JSON 输出
TITLE=$(browser-cli get-title | jq -r '.data.title')
echo "Page title: $TITLE"

# 检查元素是否存在
COUNT=$(browser-cli get-count "#login-btn" | jq -r '.data.count')
if [ "$COUNT" -gt 0 ]; then
    echo "Login button found"
    browser-cli click "#login-btn"
fi
```

### 与 jq 配合使用

```bash
# 获取快照统计信息
browser-cli snapshot | jq '.data.stats'

# 获取 refs 数量
browser-cli snapshot | jq '.data.refCount'

# 列表页建议：限定区域 + 关闭视口过滤 + 控制体积
browser-cli snapshot --selector ".m-airfly-lst" --full-page --max-chars 8000 | jq '.data.stats'

# 检查操作是否成功
RESULT=$(browser-cli click @e5)
if echo "$RESULT" | jq -e '.success' > /dev/null; then
    echo "Click successful"
else
    echo "Click failed: $(echo $RESULT | jq -r '.error')"
fi
```

## 调试技巧

```bash
# 前台运行守护进程查看日志
browser-cli server start -f

# 增加超时时间
browser-cli -t 60000 snapshot

# 检查服务状态
browser-cli server status

# 重启服务
browser-cli server restart
```

## 航班命令（flight）

```bash
# 1) 城市码查询
browser-cli flight code --city 杭州
browser-cli flight code --city hangzhou
browser-cli flight code --iata INC

# 2) 生成平台结果页 URL
browser-cli flight url --platform ctrip --from HGH --to INC --date 2026-02-21
browser-cli flight url --platform qunar --from HGH --to INC --date 2026-02-21
browser-cli flight url --platform tongcheng --from HGH --to INC --date 2026-02-21
browser-cli flight url --platform fliggy --from HGH --to INC --date 2026-02-21
browser-cli flight url --platform jd --from HGH --to INC --date 2026-02-21

# 3) 单平台查询（按含税总价升序，保留直飞+时间窗）
browser-cli flight query \
  --platform ctrip \
  --from HGH --to INC --date 2026-02-21 \
  --start 06:00 --end 09:00 \
  --direct-only \
  --top 10 \
  --sort total_price_asc \
  --output json \
  --continue-on-error

# 4) 全平台聚合查询（失败平台继续并告警）
browser-cli flight query \
  --platform all \
  --from HGH --to INC --date 2026-02-21 \
  --start 06:00 --end 09:00 \
  --direct-only \
  --top 10 \
  --sort total_price_asc \
  --output json \
  --continue-on-error

# 5) 指定乘机人（示例：一大一小）
browser-cli flight query \
  --platform all \
  --from INC --to HGH --date 2026-02-25 \
  --start 11:00 --end 14:00 \
  --adults 1 --children 1 --infants 0 \
  --top 10 \
  --sort total_price_asc \
  --output json \
  --continue-on-error

# 6) 常见 jq 查看方式
browser-cli flight query --platform all --from HGH --to INC --date 2026-02-21 \
  --start 06:00 --end 09:00 --direct-only --top 10 --sort total_price_asc --output json \
  --continue-on-error | jq '.data.results'

browser-cli flight query --platform all --from HGH --to INC --date 2026-02-21 \
  --start 06:00 --end 09:00 --direct-only --top 10 --sort total_price_asc --output json \
  --continue-on-error | jq '.data.platform_status'
```

## 往返行程最优方案（全平台）

```bash
# 示例：2/21 去程，2/24 返程（玩 3 天后返回）
mkdir -p artifacts/flight_tasks

browser-cli -t 180000 flight query \
  --platform all \
  --from HGH --to BJS --date 2026-02-21 \
  --start 06:00 --end 18:00 \
  --direct-only \
  --top 30 \
  --sort total_price_asc \
  --output json \
  --evidence-dir artifacts/flight_tasks/evidence \
  --continue-on-error \
  > artifacts/flight_tasks/hgh-bjs-2026-02-21.json

browser-cli -t 180000 flight query \
  --platform all \
  --from BJS --to HGH --date 2026-02-24 \
  --start 06:00 --end 18:00 \
  --direct-only \
  --top 30 \
  --sort total_price_asc \
  --output json \
  --evidence-dir artifacts/flight_tasks/evidence \
  --continue-on-error \
  > artifacts/flight_tasks/bjs-hgh-2026-02-24.json

# 1) 先看平台成功状态（两程都要看）
jq '.data.platform_status' artifacts/flight_tasks/hgh-bjs-2026-02-21.json
jq '.data.platform_status' artifacts/flight_tasks/bjs-hgh-2026-02-24.json

# 1.1) 看直达链接 + 截图证据
jq '.data.platform_result_urls' artifacts/flight_tasks/hgh-bjs-2026-02-21.json
jq '.data.evidence' artifacts/flight_tasks/hgh-bjs-2026-02-21.json

# 2) 过滤明显异常低价（示例阈值 300，干线场景可用；按航线自行调整）
MIN_PRICE=300

# 3) 跨平台最便宜往返（去程可在 A 平台，返程可在 B 平台）
jq -n \
  --argjson min "$MIN_PRICE" \
  --argfile out artifacts/flight_tasks/hgh-bjs-2026-02-21.json \
  --argfile ret artifacts/flight_tasks/bjs-hgh-2026-02-24.json '
  ($out.data.results | map(select(.price_tax_included >= $min)) | min_by(.price_tax_included)) as $o |
  ($ret.data.results | map(select(.price_tax_included >= $min)) | min_by(.price_tax_included)) as $r |
  {
    outbound: $o,
    return: $r,
    total_price: ($o.price_tax_included + $r.price_tax_included)
  }
'

# 4) 同平台最便宜往返（同一个 app 下单更省事）
jq -n \
  --argjson min "$MIN_PRICE" \
  --argfile out artifacts/flight_tasks/hgh-bjs-2026-02-21.json \
  --argfile ret artifacts/flight_tasks/bjs-hgh-2026-02-24.json '
  def mins($x):
    $x.data.results
    | map(select(.price_tax_included >= $min))
    | group_by(.platform)
    | map(min_by(.price_tax_included));
  (mins($out) | map({platform, platform_name, out:.})) as $o |
  (mins($ret) | map({platform, platform_name, ret:.})) as $r |
  [ $o[] as $a | $r[] as $b | select($a.platform == $b.platform) |
    {
      platform: $a.platform,
      platform_name: $a.platform_name,
      outbound: $a.out,
      return: $b.ret,
      total_price: ($a.out.price_tax_included + $b.ret.price_tax_included)
    }
  ] | sort_by(.total_price) | .[0]
'
```

## 平台失败重试模板（航班抓取）

```bash
# 初次尝试失败后，不要直接放弃。按 2 次重试继续：
# total attempts = initial + retry-1 + retry-2

# Retry-1: 扩大抓取范围（非交互 + body）
browser-cli wait --ms 3000
browser-cli snapshot --full-page --max-chars 120000 --max-refs 400 --no-interactive --no-compact
browser-cli get-text "body"
browser-cli get-html "body" --outer

# Retry-2: 切换方法（至少换一种）
# 方法 A：结果页直达 <-> 首页表单
# 方法 B：e* 引用点击 <-> CSS 选择器点击
# 方法 C：局部 selector 抽取 <-> body 全量抽取
# 方法 D：PC 结果页 <-> H5 结果页
browser-cli tabs
browser-cli get-url
browser-cli get-title
```
