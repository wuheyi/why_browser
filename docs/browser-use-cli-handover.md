# browser-use-cli 项目交接文档

> 文档版本：v1.0  
> 更新日期：2026-04-22  
> 适用对象：项目接手人、初级同学、研发工程师、运维支持、Agent/自动化工具维护者

---

## 1. 文档目的

这份文档用于完整交接 `browser-use-cli` 仓库，目标是同时满足两类读者：

1. 小白或非核心研发：快速理解这个项目“是干什么的、怎么跑起来、遇到问题先看哪里”。
2. 研发和维护者：理解真实代码结构、模块边界、协议、运行流程、关键实现细节、风险点和后续改造方向。

本文不是简单 README 汇总，而是基于代码实现做的系统化拆解。

---

## 2. 一页摘要

### 2.1 这个项目到底是什么

这是一个**本地浏览器自动化工具链**，核心能力是：

- 用命令行控制 Chrome 当前活动标签页
- 通过 DOM 快照给页面元素分配 `ref`，让人或 Agent 能稳定操作页面
- 处理普通 DOM、富文本编辑器、部分 Shadow DOM 页面
- 针对国内机票站点做了较重的垂直能力封装
- 可选地把 Codex 对话能力接入 Telegram，形成“远程机票助手”

### 2.2 它不是一个什么项目

它不是传统的 Web 服务，也不是浏览器插件产品，更不是 Playwright/Puppeteer 这种直接由 Node 控浏览器的方案。  
它采用的是：

`CLI -> 本地 daemon -> Chrome 扩展 -> 当前浏览器页面`

也就是说，**浏览器里真正执行动作的是扩展**，CLI 只是命令入口。

### 2.3 核心结论

- `cli-tools` 是主产品，`telegram-bot` 是上层包装。
- 项目设计亮点是 `snapshot + ref` 机制，这是一套非常适合 Agent 的浏览器交互模型。
- 机票查询能力已经成为项目里最重、最复杂、最脆弱的业务模块。
- 当前代码可用性不错，但维护性一般，两个最大风险文件是：
  - `plugins/chrome/background.js`
  - `cli-tools/src/browser-cli/commands/flight.ts`
- 当前缺少系统化测试与 CI，仓库里还跟踪了 `node_modules`、`dist`、日志等生成物，工程卫生一般。

---

## 3. 仓库结构总览

```text
browser-use-cli/
├── browser-cli/                # 给 Codex/Agent 用的 skill 与说明
├── cli-tools/                  # 主 CLI 工具（TypeScript）
│   ├── bin/                    # CLI 启动脚本
│   ├── src/browser-cli/        # CLI 源码
│   │   ├── commands/           # 命令注册与业务命令
│   │   ├── server/             # daemon
│   │   ├── websocket/          # CLI 到 daemon 的客户端（名字旧，实际走 HTTP）
│   │   ├── utils/              # 输出工具
│   │   └── data/               # 城市/IATA 数据
│   └── dist/                   # 编译产物（当前被跟踪）
├── plugins/chrome/             # Chrome 扩展（Manifest V3）
│   ├── manifest.json
│   └── background.js           # 扩展后台 Service Worker，核心执行层
├── telegram-bot/               # Telegram 机器人 + Codex app-server 集成
│   ├── src/
│   │   ├── codex/              # app-server JSON-RPC client
│   │   ├── telegram/           # Telegram 收发和输出格式化
│   │   ├── health/             # browser-cli 健康检查
│   │   ├── session/            # 会话状态存储
│   │   └── jobs/               # 串行任务队列
│   └── dist/                   # 编译产物
├── scripts/                    # 报表/回归脚本
├── artifacts/                  # 运行产物（已忽略）
└── docs/                       # 交接和补充文档
```

---

## 4. 名词解释

| 名词 | 含义 |
| --- | --- |
| CLI | 命令行工具，用户输入命令的入口 |
| daemon | 常驻后台进程，本项目里负责桥接 CLI 和 Chrome 扩展 |
| ref | 页面元素的稳定引用，如 `e0`、`e1`、`@e3` |
| snapshot | 页面 DOM/可访问性快照，输出可读树结构和 ref 映射 |
| Shadow DOM | Web Component 的封装 DOM；普通 `querySelector` 看不到里面的内容 |
| Service Worker | Chrome MV3 扩展的后台执行环境 |
| trusted click | 通过 Chrome DevTools 协议发鼠标事件，更像“真实用户点击” |
| evidence | 机票查询时可选的截图证据输出 |
| app-server | 本地 `codex app-server` 进程，提供会话和事件流 |
| turn | 一次完整的 Codex 对话执行 |

---

## 5. 项目目标与实际定位

### 5.1 原始目标

从代码和 README 看，项目最初目标是做一个通用浏览器自动化 CLI：

- 导航
- 点击
- 输入
- 滚动
- 获取页面文本/HTML
- 截图
- 标签页切换

### 5.2 后续演化

项目明显演化成了两层：

1. **底层通用自动化框架**
2. **上层机票站点垂直能力**

后者包括：

- 城市别名/IATA 映射
- 多平台 URL 生成
- 多平台页面抓取
- 多平台 HTML/快照解析
- 聚合排序
- 截图证据
- 回归脚本和分析脚本

### 5.3 当前真实定位

当前仓库的真实定位可以理解为：

> “一个适合 Agent 使用的本地浏览器自动化底座，附带一套面向中文机票站点的抓取与对外回复能力。”

---

## 6. 总体架构

## 6.1 逻辑分层

```mermaid
flowchart LR
  U[用户 / Shell / Agent / Telegram 用户]
  C[CLI 或 Telegram Bot]
  D[BrowserDaemon]
  E[Chrome Extension Service Worker]
  B[当前活动浏览器标签页]
  A[Codex app-server]

  U --> C
  C --> D
  D --> E
  E --> B
  C --> A
```

### 6.2 两条主链路

#### 链路 A：本地 CLI 直接控制浏览器

```mermaid
sequenceDiagram
  participant User as 用户
  participant CLI as browser-cli
  participant Daemon as BrowserDaemon
  participant Ext as Chrome Extension
  participant Page as 当前页面

  User->>CLI: browser-cli click e3
  CLI->>Daemon: HTTP POST /command
  Daemon->>Ext: WebSocket {id, action, params}
  Ext->>Page: 执行 DOM/调试协议操作
  Page-->>Ext: 返回执行结果
  Ext-->>Daemon: WebSocket {id, result}
  Daemon-->>CLI: JSON 响应
  CLI-->>User: {"success": true, ...}
```

#### 链路 B：Telegram -> Codex -> browser-cli

```mermaid
sequenceDiagram
  participant TgUser as Telegram 用户
  participant Bot as telegram-bot
  participant App as codex app-server
  participant Codex as Codex 会话
  participant CLI as browser-cli
  participant Daemon as BrowserDaemon
  participant Ext as Chrome Extension

  TgUser->>Bot: 发送文本请求
  Bot->>Bot: 健康检查 browser-cli server status
  Bot->>App: sendUserTurn
  App->>Codex: 创建 turn
  Codex->>CLI: 调用本地能力
  CLI->>Daemon: HTTP
  Daemon->>Ext: WebSocket
  Ext-->>Daemon: 执行结果
  Daemon-->>CLI: JSON
  CLI-->>Codex: 工具结果
  Codex-->>App: 最终输出 / 中间事件
  App-->>Bot: 事件流
  Bot-->>TgUser: 文本 / 图片 / 文档
```

---

## 7. 关键设计：一个 daemon，两种接口

这是最容易误解的点。

本项目**不是有两个 daemon**，而是**一个 daemon 进程同时暴露两个 server**：

- WebSocket server，监听 `127.0.0.1:19222`
  - 给 Chrome 扩展用
  - 适合长连接和异步推送命令
- HTTP server，监听 `127.0.0.1:19223`
  - 给 CLI 用
  - 适合一次请求拿一次结果

### 7.1 为什么这样设计

因为两侧通信模式不同：

- CLI 是短命令，请求/响应即可
- 扩展是驻留侧，需要持续保持连接，daemon 随时可把命令推过去

### 7.2 代码证据

- `BrowserDaemon.start()` 会先启动 WebSocket，再启动 HTTP。
- daemon 维护 `pendingRequests`，把 HTTP 请求转换成 WebSocket 指令，再把结果关联回原请求。

### 7.3 技术注意事项

`cli-tools/src/browser-cli/websocket/client.ts` 这个文件名已经过时，里面实际使用的是 `http.request()`，不是 WebSocket。  
这是一个典型的“命名遗留问题”，后续维护时很容易让新同学误解。

---

## 8. 运行时依赖与端口

## 8.1 必备依赖

- Node.js 18+
- Chrome 浏览器
- 已加载的本地 Chrome 扩展 `plugins/chrome`

## 8.2 可选依赖

- `codex app-server`
- Telegram Bot Token

## 8.3 本地端口

| 端口 | 用途 | 谁连接谁 |
| --- | --- | --- |
| 19222 | daemon 的 WebSocket server | Chrome 扩展 -> daemon |
| 19223 | daemon 的 HTTP server | CLI -> daemon |

---

## 9. CLI 子项目深度解析

目录：`cli-tools/`

### 9.1 技术栈

- TypeScript
- Commander
- Node.js 内置 `http`
- `ws`

### 9.2 编译方式

- `tsconfig.json` 使用 `NodeNext`
- 编译输出到 `dist/`
- `bin/browser-cli.js` 只是转发到 `dist/browser-cli/index.js`

### 9.3 CLI 的职责边界

CLI 本身并不直接操作浏览器。它主要做三件事：

1. 注册命令与参数
2. 规范化参数
3. 调用 daemon，并把结果包装成统一 JSON 输出

### 9.4 命令层实现风格

大部分命令文件非常薄，例如：

- `element.ts`
- `navigate.ts`
- `info.ts`
- `keys.ts`
- `scroll.ts`
- `tabs.ts`

这些文件的典型模式都是：

1. 解析命令参数
2. 把 `@e3`、`e3`、`ref=e3` 统一转成 `ref`
3. 调用 `executeCommand(action, params)`
4. 通过 `outputSuccess` / `outputError` 输出 JSON

### 9.5 CLI 输出契约

#### 成功

```json
{
  "success": true,
  "data": { "...": "..." }
}
```

#### 失败

```json
{
  "success": false,
  "error": "..."
}
```

这使得：

- shell 脚本容易接入
- `jq` 容易解析
- Agent 工具调用时稳定

---

## 10. daemon 深度解析

目录：`cli-tools/src/browser-cli/server/daemon.ts`

### 10.1 daemon 的职责

daemon 是本项目的中心桥接层，负责：

- 管理 Chrome 扩展长连接
- 接收 CLI 的 HTTP 请求
- 给请求分配唯一 `id`
- 维护超时和 pending request 映射
- 把浏览器执行结果回传给 CLI

### 10.2 核心状态

- `extensionWss`
- `httpServer`
- `extensionClient`
- `pendingRequests: Map<string, PendingRequest>`

### 10.3 请求流转方式

1. CLI 发 HTTP `POST /command`
2. daemon 解析出 `{ action, params, timeout }`
3. daemon 生成 `randomUUID()`
4. daemon 向扩展发 WebSocket 消息：

```json
{
  "id": "uuid",
  "action": "click",
  "params": { "ref": "e3" }
}
```

5. 扩展处理后返回：

```json
{
  "id": "uuid",
  "result": { "success": true, "tag": "button" }
}
```

6. daemon 用 `id` 找到 `pendingRequests` 中对应项并 resolve

### 10.4 超时与断连

- 每个请求都有超时定时器
- 扩展断开连接时，daemon 会把所有 pending 请求全部失败掉
- 这是正确的做法，否则 CLI 会卡死

### 10.5 daemon 的启动方式

`browser-cli server start` 有两种模式：

- 默认后台模式：`spawn('node', [daemonScript], { detached: true })`
- 前台模式：直接 `import('../server/daemon.js')` 并常驻

### 10.6 PID 文件

daemon PID 文件位于系统临时目录：

`/tmp/browser-cli-daemon.pid`  

设计上够用，但缺点是：

- 多用户/多实例场景不友好
- 没有命名空间隔离

---

## 11. Chrome 扩展深度解析

目录：`plugins/chrome/`

这是整个项目最核心的执行层。

## 11.1 扩展权限

扩展声明了以下高权限能力：

- `activeTab`
- `tabs`
- `scripting`
- `debugger`
- `alarms`
- `downloads`
- `host_permissions: <all_urls>`

这说明它不是普通页面助手，而是一个具备**全站 DOM 执行 + DevTools 输入模拟 + 截图 + 下载能力**的本地自动化执行器。

## 11.2 运行形态

Chrome Manifest V3 的 `background.js` 是 **Service Worker**，不是常驻页面。

这意味着：

- 浏览器可能回收 worker
- 需要额外保活机制

项目使用了两套保活/重连手段：

1. `chrome.alarms` 每约 25 秒触发一次
2. 标签页激活时检查 WebSocket 是否还在线

## 11.3 与 daemon 的协议

扩展启动后会主动连：

`ws://127.0.0.1:19222`

daemon 下发消息格式：

```json
{
  "id": "uuid",
  "action": "snapshot",
  "params": { ... }
}
```

扩展返回格式：

```json
{
  "id": "uuid",
  "result": { ... }
}
```

### 11.4 核心设计思想：snapshot-first

扩展里最重要的实现不是点击，而是 `snapshot`。

原因：

- 传统自动化直接靠 CSS selector，不稳定
- Agent 很难从原始 HTML 理解页面
- `snapshot` 能把页面整理成“人和模型都能读”的树结构

#### snapshot 输出包含什么

- 页面结构树
- 每个交互元素的 `ref`
- `refs` 映射表
- 页面 URL 和标题
- 统计信息：字符数、token 估算、截断情况

#### 示例

```text
- button "搜索" [ref=@e3]
- textbox "出发城市" [ref=@e4]
```

#### 为什么好用

因为后续命令只需要：

- `browser-cli click e3`
- `browser-cli fill e4 "杭州"`

这样比传复杂 selector 更稳定，也更适合 Agent 推理。

## 11.5 ref 机制

扩展通过给节点写入：

- `data-deepagents_click_id`
- `data-da-ref`

来保存临时引用关系。

注意：

- ref 是**当前页面快照时刻**的临时引用
- 页面刷新、重渲染、路由切换后 ref 可能失效
- 所以实战上要尽量遵循：

`snapshot -> 立即操作 -> 再 snapshot`

## 11.6 元素定位策略

大部分命令支持以下定位方式，按优先级大致如下：

1. `ref`
2. CSS selector
3. index
4. 坐标（部分命令）

并且大量实现支持**递归查找 open Shadow DOM**。

这意味着：

- 对标准页面足够
- 对部分 Web Component 页面也可用
- 对 closed Shadow DOM 无能为力，这是浏览器模型限制，不是本项目限制

## 11.7 点击实现

点击逻辑分两层：

### 第一层：trusted click

优先走 `chrome.debugger` + `Input.dispatchMouseEvent`

优点：

- 更接近真实用户点击
- 某些站点只认 DevTools 输入事件
- 对复杂前端框架更有效

### 第二层：DOM synthetic click fallback

如果 trusted click 失败，则回退到页面脚本内模拟：

- pointerover
- mouseover
- pointermove
- mousemove
- pointerdown
- mousedown
- pointerup
- mouseup
- `element.click()` 或 `click` 事件

这个事件链比普通 `element.click()` 更完整。

## 11.8 输入实现分层

项目把输入能力分成三档：

### A. `fill`

适用于：

- 普通 `<input>`
- 普通 `<textarea>`
- 简单 `contentEditable`

实现方式：

- 清空
- 赋值
- 触发 `input` / `change`

### B. `input-text`

适用于：

- 富文本编辑器
- 需要键盘输入语义的网站

实现方式：

- 查找真正可编辑节点
- 聚焦
- 逐字符模拟 `keydown` / `keypress` / `keyup`
- 尝试 `execCommand('insertText')`
- 失败时回退到 `InputEvent + Selection Range`

### C. `shadow-input`

适用于：

- 输入框在 open Shadow DOM 内
- 页面结构复杂，常规 `snapshot`/selector 不稳定

实现方式：

- 递归遍历 open Shadow DOM
- 对候选输入框打分排序
- 优先当前深层 active element
- 支持自动提交：
  - `enter`
  - `ctrl-enter`
  - 自动寻找附近发送按钮

### 11.9 键盘实现

`press` 不是简单地发三次键盘事件，它对多个常用键做了增强逻辑：

- `Enter`
  - 在输入框里会尝试触发表单提交
  - 会尝试寻找附近搜索按钮
  - 在按钮或链接上会直接 click
- `Tab`
  - 会计算可聚焦元素列表并切换焦点
- `Escape`
  - 尝试关闭模态框或 blur 当前元素
- `Backspace`
  - 会直接改 input/textarea 的值并触发 input 事件
- `Ctrl/Cmd+A`
  - 在文本框中执行全选

这比“只分发 KeyboardEvent”更接近真实用户行为。

## 11.10 截图实现

截图逻辑也是两层：

### 优先：DevTools 截图

使用：

- `Page.getLayoutMetrics`
- `Page.captureScreenshot`

优点：

- 可以做全页截图
- 可控 scale
- 能获取更清晰输出

### 回退：`captureVisibleTab`

如果 DevTools 截图失败，回退到：

- 当前视口截图

限制：

- 全页模式会降级成视口模式
- 高倍缩放可能失效

## 11.11 其他能力的真实语义

### `upload`

不会帮你自动设置本地文件路径，只会：

- 找到 `<input type=file>`
- 打开文件选择对话框

### `pdf`

不会直接保存 PDF 文件，只会：

- 调起浏览器打印
- 让用户自己选择“保存为 PDF”

### `downloadImage`

通过 `chrome.downloads` 下载页面图片，支持：

- 指定 URL
- 自动选最大图片

---

## 12. `flight` 业务模块深度解析

目录：`cli-tools/src/browser-cli/commands/flight.ts`

这是仓库里最复杂的文件，也是当前业务价值最高、维护风险最大的文件。

## 12.1 这部分解决什么问题

它把通用浏览器自动化封装成了机票查询业务能力：

- 城市名 -> IATA
- IATA -> 城市信息
- 生成不同平台的机票结果页 URL
- 打开页面并抓取航班列表
- 多平台聚合去重、过滤、排序
- 可选截图取证

## 12.2 它的内部结构

从职责看，`flight.ts` 同时承担了至少 6 个子系统：

1. 城市编码数据与归一化
2. 路线上下文构建
3. 平台 URL 生成
4. 平台抓取流程控制
5. 平台 HTML/快照解析器
6. 命令行入口与输出契约

这也是它过大的根本原因。

## 12.3 城市数据层

数据源在：

`cli-tools/src/browser-cli/data/city-codes.cn.json`

启动时会构建两张索引：

- `cityByIata`
- `cityByAlias`

支持：

- 中文城市名
- 英文城市名
- 机场名
- alias 模糊别名

还内置了一些都市圈优先 code，如：

- `BJS`
- `SHA`
- `WUH`

## 12.4 对外命令

### `flight code`

作用：

- 城市别名查 IATA
- IATA 反查城市

### `flight url`

作用：

- 只负责生成某平台结果页 URL

适合：

- 调试 URL 正不正确
- 在出问题时先验证路由上下文

### `flight shot`

作用：

- 定位某个具体航班号
- 滚动到对应行
- 截图保存

特点：

- snapshot-first
- 定位失败会回退到 HTML row selector
- 飞猪会额外处理通知弹窗

### `flight query`

作用：

- 查询一个或多个平台
- 聚合结果
- 过滤
- 排序
- 可选证据截图

这是对外最核心接口。

## 12.5 `flight query` 主流程

可概括为：

1. 校验参数
2. 构建 `RouteContext`
3. 选择平台列表
4. 为每个平台生成结果页 URL
5. 逐个平台执行 `fetchPlatform`
6. 统计平台状态
7. 聚合全部航班
8. `dedupe -> filter -> sort -> slice(topN)`
9. 输出 JSON

## 12.6 平台抓取策略差异

### 携程 `ctrip`

策略：

- 打开结果页 URL
- 等待 `.flight-item`
- 反复滚动，处理懒加载
- 优先解析 `.flight-list`
- 再退化到 body
- 还会退化到全页 snapshot 解析

特点：

- 对懒加载、骨架屏处理较多
- 有 skeleton only 检测，避免误判为空页

### 同程 `tongcheng`

策略：

- 打开结果页
- 优先解析 `.dataListContainer`
- 回退到 body

特点：

- 结构相对简单

### 飞猪 `fliggy`

策略：

- 打开结果页
- 直接 body parse
- 特殊处理弹窗

特点：

- 结果页状态性较强
- 弹窗会干扰截图和定位

### 去哪儿 `qunar`

策略：

- 打开结果页
- 解析 `.m-airfly-lst`
- 读取 `.m-page` 中分页器
- 翻页抓取所有页

特点：

- 是目前少数显式处理分页的站点

### 京东 `jd`

策略最特别，不是单纯结果页 URL 抓取，而是有完整的页面状态构建流程：

1. 打开京东机票首页
2. 从首页城市选择弹窗选择出发地/目的地
3. 点击查询
4. 打开更多日期
5. 选择指定日期
6. 最终进入 `flightList`
7. 再用快照/HTML 解析

如果上述流程失败，再回退到：

- 直接打开 `flightList`
- 广域快照
- body parse

这说明 JD 页面很依赖站点状态和前端交互，不适合只靠 URL 静态直达。

## 12.7 解析策略

`flight.ts` 并不是只依赖一种解析方式，而是混合使用：

- HTML 结构解析
- 全页 snapshot 文本解析
- 行文本匹配
- 平台专用 selector

这是一种很实用但也比较脆弱的工程策略，优点是“能跑起来”，缺点是“站点一变就要修”。

## 12.8 过滤与排序

最终结果会做：

- 去重
- 起飞时间窗口过滤
- 是否直飞过滤
- 价格升序排序
- 截取 top N

当前仅支持：

- `sort = total_price_asc`
- `output = json`

## 12.9 `platform_status` 的作用

返回里有 `platform_status`，这对排障非常重要。它会告诉你：

- 平台是否成功
- 尝试了几次
- 解析出了多少航班
- 过滤后还剩多少
- 最终 URL / title
- 失败原因

这部分是运维和研发最应该优先看的字段。

## 12.10 `flight shot` 定位流程

定位逻辑大致是：

1. 对页面做 selector-scoped 或 full snapshot
2. 找包含目标航班号的行
3. 从邻近行提取 `ref`
4. `scrollIntoView`
5. 若 ref 失效，则回退到 HTML row selector
6. 截图

这个逻辑说明：  
项目并不是做“OCR 找字截图”，而是做“DOM/snapshot 定位后截图”。

---

## 13. Telegram Bot 子项目深度解析

目录：`telegram-bot/`

这个子项目的定位不是“直接操作浏览器的 bot”，而是：

> “把 Codex 会话系统接到 Telegram，再借由 Codex 去调用本地 browser-cli 能力。”

## 13.1 技术栈

- TypeScript
- Telegraf
- Pino
- Execa
- PQueue
- Zod

## 13.2 启动流程

1. `loadConfig()` 读取 `.env`
2. 构造 `AppServerClient`
3. 初始化 `SessionManager`
4. 启动 `codex app-server`
5. 初始化 `JobQueue`
6. 启动 Telegram bot

## 13.3 配置项重点

### 必填

- `TELEGRAM_BOT_TOKEN`

### 重要可选项

- `TELEGRAM_ALLOWED_USER_IDS`
- `CODEX_APP_SERVER_CMD`
- `CODEX_APP_SERVER_CWD`
- `CODEX_HOME`
- `STATE_FILE`
- `QUEUE_LIMIT`
- `TURN_TIMEOUT_MS`
- `BROWSER_CLI_HEALTHCHECK_CMD`

### Telegram 媒体安全策略

- `workspace_only`
- `absolute_any`
- `artifacts_only`

这决定了 bot 允许发送哪些本地文件。

## 13.4 SessionManager

作用：

- 用 JSON 文件记录每个 chat 的活跃会话
- 支持 bot 重启后恢复会话关联

存储内容包括：

- `activeConversationId`
- `activeSessionId`
- 更新时间

## 13.5 JobQueue

作用：

- 把 Telegram 用户请求串行化执行
- 全局并发固定为 1

为什么这么做：

- 浏览器是共享的
- 当前活动标签页是共享资源
- 多个任务并发操作同一浏览器几乎一定会相互污染

所以它牺牲吞吐量，换取行为可控。

## 13.6 browser-cli 健康检查

每次用户发起任务前，bot 会执行：

`browser-cli server status`

检查：

- daemon 是否在运行
- Chrome 扩展是否已连接

如果失败，直接终止本次任务，不让 Codex 瞎猜。

这是一项很好的工程措施。

## 13.7 AppServerClient

这是 Telegram bot 最重要的集成层。

它负责：

- 启动 `codex app-server`
- 通过 JSON-RPC 和它通信
- 创建/恢复 conversation
- 监听事件流
- 等待 turn 完成
- 自动处理断线重连

### 它做了哪些兼容处理

#### 1. 自动拒绝审批请求

遇到：

- `execCommandApproval`
- `applyPatchApproval`
- `item/commandExecution/requestApproval`
- `item/fileChange/requestApproval`

会自动回：

- `denied` / `decline`

#### 2. `requestUserInput` 自动空回答

这意味着：

- Telegram bot 模式不支持真正交互式多选/表单

#### 3. 动态 tool call 不支持

遇到 `item/tool/call` 时会返回失败信息

#### 4. `sendUserTurn` 的 `sandboxPolicy` 兼容

它会先尝试：

```json
{ "mode": "danger-full-access" }
```

失败后再回退成：

```json
{ "type": "danger-full-access" }
```

这说明作者在兼容不同版本 app-server 协议。

## 13.8 事件流处理

bot 等待 turn 完成时，核心看以下事件：

- `agent_message_delta`
- `agent_message`
- `task_complete`
- `turn_aborted`
- `error`
- `stream_error`
- 审批请求事件

最终把这些事件归一成：

- `completed`
- `failed`
- `aborted`
- `approval_requested`

## 13.9 输出层：为什么写得这么复杂

`telegram/output.ts` 的复杂度非常高，因为 Telegram 本身对消息格式限制很多。

它主要做了这些事：

### 文本清洗

- 把 HTML-like 内容转成 Markdown-like
- 把 Markdown 表格转成代码块
- 再把文本转换成 Telegram HTML
- 如果 Telegram 报实体解析错误，再回退成纯文本

### 大消息切片

- 超长文本按换行优先切分

### 自动发送本地媒体

从模型输出或事件中提取本地文件路径，然后：

- 按策略判断能不能发
- 自动识别类型：
  - 图片
  - 语音
  - 音频
  - 文档
- 发送成功后，把路径从文本里移除

### 去重与降级

- 已发送的媒体不会重复发送
- 图片发送失败时会回退成文档发送

这部分是“让 Agent 输出变成 Telegram 友好结果”的关键中间层。

## 13.10 README 与实现的一个差异

README 提到 “Final-only output mode”，但真实实现里：

- 不转发 `agent_message_delta`
- 但会转发 `agent_message`
- 最终输出阶段会做去重，避免重复发一次相同内容

所以更准确的说法是：

> “不流式转发 delta，但允许中间完整 agent_message 前推。”

---

## 14. 重要实现偏差与维护注意事项

### 14.1 `eval` 命令名与真实行为不一致

CLI 暴露了：

```bash
browser-cli eval <code>
```

从命令名看像是“执行任意 JS”。  
但扩展里实际 `case 'eval'` 走的是 `evalScript()`，只支持预定义动作，例如：

- `findImages`
- `downloadLargestImage`
- `downloadImage:<url>`

而文件里另有一个 `executeJS()`，但当前未接入消息路由，属于死代码/未使用代码。

这是交接中必须明确提醒的点，否则新同学会误以为 CLI 可以执行任意页面 JS。

### 14.2 `websocket/client.ts` 不是 WebSocket client

它实际走的是 HTTP。  
建议后续改名成更准确的 `daemonClient.ts`。

### 14.3 `final-only` 文档与实现不完全一致

上文已说明，文档描述比实现更“保守”。

### 14.4 `upload` 和 `pdf` 不是全自动

- `upload` 只会弹出文件选择框
- `pdf` 只会打开打印窗口

不要把它们误以为是完全无人值守能力。

---

## 15. 对初学者最有用的“10 分钟上手”

## 15.1 只想本地用 CLI

### 第一步：安装和编译 CLI

```bash
cd /Users/wuheyi/Documents/code/browser-use-cli/cli-tools
npm install
npm run build
npm link
```

### 第二步：安装 Chrome 扩展

1. 打开 `chrome://extensions/`
2. 打开开发者模式
3. 加载 `plugins/chrome`

### 第三步：启动 daemon

```bash
browser-cli server start
browser-cli server status
```

只要状态里看到：

- `running: true`
- `extensionConnected: true`

就说明主链路通了。

### 第四步：遵循标准操作套路

```bash
browser-cli navigate https://example.com
browser-cli snapshot
browser-cli click e3
browser-cli fill e4 "hello"
browser-cli press Enter
```

### 最重要的经验

不要上来就盲点 selector。  
先 `snapshot`，看 `ref`，再操作。

## 15.2 只想启动 Telegram Bot

```bash
cd /Users/wuheyi/Documents/code/browser-use-cli/telegram-bot
npm install
npm run build
npm run start
```

前提：

- 先让 `browser-cli server status` 正常
- `codex app-server` 能启动
- `.env` 已配置 Telegram Token

---

## 16. 对研发最有用的“代码阅读顺序”

建议按这个顺序读：

1. `cli-tools/src/browser-cli/index.ts`
2. `cli-tools/src/browser-cli/server/daemon.ts`
3. `cli-tools/src/browser-cli/websocket/client.ts`
4. `plugins/chrome/background.js`
5. `cli-tools/src/browser-cli/commands/flight.ts`
6. `telegram-bot/src/main.ts`
7. `telegram-bot/src/codex/appServerClient.ts`
8. `telegram-bot/src/telegram/bot.ts`
9. `telegram-bot/src/telegram/output.ts`

为什么这样读：

- 先看主链路
- 再看执行层
- 最后看业务层和外部集成

---

## 17. 常见问题与排障手册

## 17.1 `Daemon not running`

现象：

- CLI 返回连接失败

处理：

```bash
browser-cli server start
browser-cli server status
```

## 17.2 `Chrome Extension not connected`

现象：

- daemon 在，但 `extensionConnected: false`

排查顺序：

1. 扩展是否已启用
2. 是否打开了某个页面
3. 是否被浏览器回收
4. 刷新页面
5. 重新加载扩展

## 17.3 `No active tab found`

现象：

- 扩展命令报没有活动标签页

处理：

- 确保当前窗口有打开的标签页
- 确保切回 Chrome 当前窗口

## 17.4 `ref` 失效

现象：

- 刚刚的 `e3` 现在点不到

原因：

- 页面刷新
- 懒加载重渲染
- SPA 重新挂载 DOM

处理：

- 重新 `snapshot`

## 17.5 `flight query` 某平台偶发失败

这是正常现象，不一定是代码 bug。常见原因：

- 页面骨架屏未结束
- 平台反爬
- 页面状态没构建完整
- DOM 改版

建议：

- 先看 `platform_status`
- 需要批量任务时加 `--continue-on-error`

## 17.6 Telegram 格式报错

现象：

- Telegram 提示不能解析实体

处理：

- 当前实现会自动回退成纯文本
- 如果经常触发，优先检查模型输出里是否混入了不闭合标签或复杂嵌套格式

## 17.7 Telegram 没发出图片

排查：

1. 文件路径是否真实存在
2. 路径是否被 `pathPolicy` 拦住
3. 是否之前已经发过相同文件
4. Telegram 是否拒绝作为 photo 发送

## 17.8 app-server 启动失败

排查：

1. `codex app-server` 命令本身能否在 shell 中启动
2. `CODEX_HOME` 是否有问题
3. 当前模型配置是否可用

---

## 18. 安全、权限与边界

## 18.1 浏览器权限很大

扩展拥有：

- 全站访问
- DevTools debugger
- 下载能力

所以它本质上是“高度受信任的本地自动化组件”。

适用前提：

- 运行在受信任的本机
- 操作者清楚自己在做什么

## 18.2 Telegram bot 默认拒绝审批

这意味着：

- 在 bot 模式下，不应该依赖需要人工批准的交互

## 18.3 文件发送边界

通过 `TelegramMediaPathPolicy` 做了显式限制，避免 bot 把任意本地文件发出去。

---

## 19. 当前工程风险与技术债

## 19.1 超大文件

### `plugins/chrome/background.js`

问题：

- 同时承担协议处理、页面执行、截图、输入、下载、保活、导航等职责
- 极难做单元测试
- 一改就容易牵一发动全身

### `flight.ts`

问题：

- 同时承担数据、流程、解析器、命令入口
- 各平台逻辑强耦合
- selector/解析规则没有独立配置层

## 19.2 缺少测试和 CI

当前没有看到：

- `tests/`
- `spec`
- GitHub Actions CI

目前只有脚本级回归，如：

- `scripts/run-flight-query-regression.js`

这对频繁变化的站点抓取项目来说风险偏高。

## 19.3 仓库卫生一般

当前 Git 实际跟踪了：

- `cli-tools/node_modules/*`
- `cli-tools/dist/*`
- `telegram-bot/logs/bot.log`

这说明仓库更接近工作快照，而不是干净源码仓库。

问题：

- diff 噪音大
- 容易提交无关改动
- 新人容易误解哪些是源码、哪些是生成物

## 19.4 文档与实现偏差

主要有三类：

1. `eval` 行为说明不准确
2. `final-only` 描述与 bot 实际转发行为不完全一致
3. `websocket/client.ts` 命名误导

---

## 20. 推荐的重构方向

如果后续要继续长期维护，建议按以下顺序改造。

## 20.1 第一优先级：拆 `background.js`

建议拆成：

- `protocol/`
- `dom/locator/`
- `dom/snapshot/`
- `actions/click.ts`
- `actions/input.ts`
- `actions/keyboard.ts`
- `actions/screenshot.ts`
- `actions/download.ts`
- `lifecycle/keepalive.ts`

目标：

- 降低单文件复杂度
- 让命令路由和具体执行解耦

## 20.2 第二优先级：拆 `flight.ts`

建议拆成：

- `flight/data/cityCodes.ts`
- `flight/core/context.ts`
- `flight/core/filter.ts`
- `flight/platforms/ctrip.ts`
- `flight/platforms/jd.ts`
- `flight/platforms/fliggy.ts`
- `flight/platforms/qunar.ts`
- `flight/platforms/tongcheng.ts`
- `flight/parsers/`
- `flight/commands/query.ts`
- `flight/commands/shot.ts`

目标：

- 每个平台独立维护
- 降低互相污染

## 20.3 第三优先级：补契约测试

建议至少补三类测试：

1. 纯函数测试
   - IATA 归一化
   - 时间窗口过滤
   - 去重
2. 解析器快照测试
   - 给固定 HTML / snapshot 文本，验证解析结果
3. 协议测试
   - daemon <-> extension 消息格式

## 20.4 第四优先级：清理仓库生成物

建议：

- 取消跟踪 `node_modules`
- 取消跟踪 `dist`
- 取消跟踪运行日志
- 补完善 `.gitignore`

## 20.5 第五优先级：统一文档和实现

优先修正文档里最容易误导人的地方：

- `eval`
- Telegram 输出模式
- 客户端文件命名

---

## 21. 建议的维护原则

1. 浏览器相关改动优先验证 `browser-cli server status`
2. 页面交互优先走 `snapshot -> ref`，避免直接堆 selector
3. 改站点抓取逻辑时，优先保留旧 fallback，不要一次性删光旧路径
4. 对机票平台改动要保留 `platform_status` 和 `warnings`
5. Telegram 输出问题不要先怀疑模型，先看 `output.ts`
6. 所有“看起来像 bug 的偶发抓取失败”，都要先区分是：
   - 代码 bug
   - 反爬
   - 页面状态问题
   - DOM 改版

---

## 22. 交接清单

新接手同学建议按下面 checklist 完成接手：

### 环境侧

- 能本地启动 `browser-cli server start`
- 能看到 `extensionConnected: true`
- 能完成一次 `navigate -> snapshot -> click`
- 能执行一次 `flight query`
- 能看懂 `platform_status`
- 如需 bot，能启动 `telegram-bot`

### 代码侧

- 读完主链路 9 个文件
- 理解一个 daemon 两种接口
- 理解 `snapshot/ref` 机制
- 理解 `flight query` 是平台聚合器
- 理解 Telegram bot 本质是 Codex 外壳

### 维护侧

- 知道 `background.js` 和 `flight.ts` 是高风险区域
- 知道当前缺测试
- 知道文档和实现有轻微漂移

---

## 23. 最后总结

这个项目的核心价值不在“它能点网页”，而在于它把浏览器自动化做成了**适合 Agent 使用的本地执行底座**：

- `snapshot` 让页面变成可推理结构
- `ref` 让操作变成可稳定引用
- daemon 让短命令和长连接扩展分工明确
- 机票模块把通用自动化提升成了业务能力
- Telegram bot 又把业务能力变成了远程对话入口

如果只是临时使用，这套系统已经够实用。  
如果要长期维护，就必须把当前“可用但重耦合”的实现，逐步演进成“可测、可拆、可定位问题”的结构。

---

## 24. 附：常用命令速查

### browser-cli

```bash
browser-cli server start
browser-cli server status
browser-cli navigate https://example.com
browser-cli snapshot
browser-cli click e3
browser-cli fill e4 "hello"
browser-cli press Enter
browser-cli get-title
browser-cli get-url
browser-cli flight code --city 杭州
browser-cli flight url --platform ctrip --from HGH --to BJS --date 2026-02-21
browser-cli flight query --platform all --from HGH --to BJS --date 2026-02-21 --start 06:00 --end 23:00 --top 10 --output json --continue-on-error
```

### telegram-flight-bot

```bash
telegram-flight-bot start
telegram-flight-bot status
telegram-flight-bot stop
telegram-flight-bot restart
```

