# OpenClaw 现有浏览器直连方案 vs 浏览器插件 Relay 方案

## 1. 文档目的

这份文档回答你现在最关心的问题：

1. OpenClaw 最新的“现有浏览器直连”方案到底是不是已经正式存在。
2. 它和传统的“Chrome 扩展 / Relay / 本地桥接”方案在技术架构上有什么本质差异。
3. 两者各自的优缺点是什么。
4. 如果把它放到当前仓库的语境里，应该怎么判断是否值得迁移。

本文讨论的两条路线分别是：

- **方案 A：浏览器插件 Relay**
  这里既包括 OpenClaw 自己文档中的 Chrome extension relay，也包括当前仓库这类 `CLI -> daemon -> MV3 extension -> tab` 的实现。
- **方案 B：Chrome DevTools 直连 / existing-session attach**
  也就是 OpenClaw 现在接入的官方 Chrome DevTools MCP `--autoConnect` 路线。

---

## 2. 结论先说

### 2.1 确认结论

是的，OpenClaw 现在**正式支持**“不装浏览器扩展，直接连接到用户现有 Chrome 会话”的方案。

但这个结论必须带两个限定：

1. 这条路不是“完全零配置”，而是**免装扩展**。
2. 它不是“裸连浏览器”，而是走**官方 Chrome DevTools MCP 的授权式 attach 流程**。

更准确地说，OpenClaw 现在有三条浏览器路线：

- `openclaw`：OpenClaw 自己管理的隔离浏览器
- `chrome` / extension relay：扩展桥接控制真实浏览器
- `user` / existing-session：通过官方 Chrome DevTools MCP 连接真实浏览器会话

OpenClaw 官方文档已经明确写了：

- `openclaw` 是“managed, isolated browser”
- `user` 是“built-in Chrome MCP attach profile for your real signed-in Chrome session”

### 2.2 判断结论

如果你的核心诉求是：

- 少装东西
- 少维护浏览器扩展
- 直接复用用户真实登录态
- 让 agent 接管正在使用的浏览器

那么 **Chrome DevTools 直连** 是更现代、也更值得优先评估的方向。

如果你的核心诉求是：

- 更细粒度地把权限限制在某个 tab
- 不依赖 Chrome 144+ 的新授权 attach 流
- 想保留完全自定义的浏览器控制层
- 需要一些 OpenClaw existing-session 目前还不支持的操作能力

那么 **插件 Relay** 仍然有价值。

### 2.3 一句话建议

对你这个仓库而言，如果目标是降低安装门槛、减少自维护成本、向官方能力靠拢，我会建议认真考虑迁移到 **“官方 Chrome DevTools MCP / direct attach”**；但前提是先接受它在“用户授权、浏览器版本、实时 attach 稳定性、功能覆盖”上的新边界。

---

## 3. 这次调研确认到的事实

## 3.1 OpenClaw 仍然保留扩展 Relay

OpenClaw 的扩展文档依然存在，而且写得很明确：

- 扩展是浏览器 relay
- 要 `openclaw browser extension install`
- 要到 `chrome://extensions` 里 “Load unpacked”
- 通过 toolbar button 手动 attach / detach

它的结构也写得很清楚：

- Browser control service
- Local relay server
- Chrome MV3 extension using `chrome.debugger`

也就是说，**扩展 relay 没有消失**，只是已经不再是唯一的真实浏览器接管方式。

## 3.2 OpenClaw 正式支持 existing-session via Chrome DevTools MCP

OpenClaw 的 `Browser` 文档已经把这条路写成正式功能：

- built-in profile: `user`
- `driver: "existing-session"`
- transport: `chrome-mcp`
- 使用官方 Chrome DevTools MCP `--autoConnect`

并且文档明确写到：

- 复用已打开标签页和登录态
- 目标浏览器需要 `144+`
- 需要在 `chrome://inspect/#remote-debugging` 启用 remote debugging
- attach 时需要用户确认授权 prompt

这已经不是“社区 hack”，而是 OpenClaw 官方文档承认的正式路径。

## 3.3 官方 Chrome 也已经提供了这个 attach 流程

Chrome for Developers 2025 年 12 月的官方博客明确宣布：

- Chrome DevTools MCP server 增加了直接连接活跃浏览器会话的能力
- 可以复用现有浏览器 session
- 需要在 Chrome 里开启 remote debugging
- `--autoConnect` 会向正在运行的 Chrome 请求 attach
- 每次请求远程调试会话时，Chrome 都会弹出用户授权对话框
- 调试会话激活时，Chrome 会显示 “Chrome is being controlled by automated test software” banner

所以 OpenClaw 现在这条“直连已有浏览器”路线，底层并不是自己发明了一套私有协议，而是**跟着 Chrome 官方 MCP attach 能力走**。

---

## 4. 需要纠正的一个误区：它不是“真零安装”

你说“授权后不需要任何安装就可以操作”，这个说法**方向基本对，但不够准确**。

更准确的描述是：

- **不需要安装浏览器扩展**
- **但仍然需要浏览器和 agent 侧具备 Chrome DevTools MCP 能力**
- **仍然需要在浏览器里启用 remote debugging，并在 attach 时批准授权**

也就是说，省掉的是：

- 扩展安装
- 扩展更新
- relay 配置
- extension token / port / local relay 维护

没有省掉的是：

- Chrome 版本要求
- MCP server 能力
- remote debugging 启用
- 用户授权

对于 OpenClaw 用户来说，这条路之所以看起来“几乎免安装”，是因为：

- OpenClaw 可以在内部帮你拉起 `npx chrome-devtools-mcp@latest --autoConnect`
- 你感知不到太多底层配置

但从技术上讲，它仍然不是无前置条件。

---

## 5. 两条路线的技术架构对比

## 5.1 插件 Relay 方案

### OpenClaw 官方扩展 relay 架构

OpenClaw 扩展文档给出的结构是：

```mermaid
flowchart LR
  A["Agent / browser tool"] --> B["Browser control service"]
  B --> C["Local relay server (loopback CDP)"]
  C --> D["Chrome MV3 Extension"]
  D --> E["Attached browser tab"]
```

关键点：

- 中间有 relay
- 需要装扩展
- 需要手动 attach 某个 tab
- 扩展通过 `chrome.debugger` 进入浏览器控制链路

### 当前仓库的插件方案

当前仓库的实现也属于这个大类，只是更轻量、更自定义：

```mermaid
flowchart LR
  A["browser-cli"] -->|"HTTP 19223"| B["daemon"]
  B -->|"WebSocket 19222"| C["MV3 extension service worker"]
  C -->|"chrome.scripting / chrome.debugger"| D["Active tab"]
```

本仓库代码中的关键证据：

- daemon 同时起 HTTP 19223 和 WS 19222：`cli-tools/src/browser-cli/server/daemon.ts`
- 扩展后台通过 WebSocket 连 daemon：`plugins/chrome/background.js`
- 真实页面操作靠 `chrome.scripting.executeScript`
- 更拟真的点击靠 `chrome.debugger.sendCommand(..., 'Input.dispatchMouseEvent', ...)`

所以本仓库本质上是：

> 自建了一套“本地 daemon + MV3 扩展 + 页面注入”的 relay 架构。

---

## 5.2 Chrome DevTools 直连 / existing-session attach 方案

这条路线的核心结构更短：

```mermaid
flowchart LR
  A["Agent / OpenClaw"] --> B["chrome-devtools-mcp"]
  B -->|"--autoConnect / browserUrl / wsEndpoint"| C["Chrome DevTools Protocol"]
  C --> D["Running Chrome profile"]
```

如果是 OpenClaw 的 `user` profile：

```mermaid
flowchart LR
  A["OpenClaw browser tool profile=user"] --> B["chrome-devtools-mcp --autoConnect"]
  B --> C["Chrome 144+ live session attach"]
  C --> D["User signed-in Chrome session"]
```

关键点：

- 不需要扩展
- 不需要 relay extension
- 不需要额外 daemon 去桥接扩展消息
- 直接由 Chrome DevTools MCP server 与浏览器做 CDP 连接

---

## 6. 这两条路线的“控制语义”差异

## 6.1 插件 Relay 的控制语义

插件 relay 更像：

- 先把一部分控制能力嵌进浏览器
- 再通过本地桥接把命令送进去

这带来两个特点：

1. 浏览器侧有自定义执行层
2. 你的团队可以完全决定“怎么点、怎么输、怎么 snapshot、怎么打标、怎么做 fallback”

当前仓库就是典型例子：

- 自己定义 `snapshot`
- 自己定义 `@e1` 这套 ref
- 自己给 DOM 打 `data-da-ref`
- 自己决定哪些动作走 `chrome.debugger`
- 自己决定哪些动作走 injected script

### 这意味着什么

优点是自由度高。

缺点是你自己要承担：

- 功能实现
- 兼容性
- MV3 生命周期问题
- DOM 污染问题
- relay / daemon / reconnect 问题

## 6.2 DevTools 直连的控制语义

Chrome DevTools 直连更像：

- 不在浏览器里预埋你自己的执行层
- 而是直接使用 Chrome 官方暴露出来的调试/控制通道

这意味着：

- 少一个自定义中间层
- 更接近官方能力面
- 更容易复用 DevTools 的网络、性能、控制台、元素、截图、页面管理能力

### 这意味着什么

优点是：

- 架构更短
- 维护面更小
- 能力更官方

缺点是：

- 你受官方能力和官方 attach 模型约束更大
- 你不能像自定义扩展那样任意设计浏览器内协议和 fallback 逻辑

---

## 7. 优缺点逐项对比

## 7.1 安装与部署

### Chrome DevTools 直连

优点：

- 不需要安装浏览器扩展
- 不需要 “Load unpacked”
- 不需要维护扩展目录、扩展更新、扩展 pin、扩展 options
- 少一套 relay 配置

缺点：

- 需要 Chrome 144+ 的 live-session attach 流程
- 需要启用 remote debugging
- 需要用户现场确认授权
- 在多浏览器 / 多 profile 场景下仍然要做 `userDataDir` 之类的配置

### 插件 Relay

优点：

- 一次安装后，后续使用路径更固定
- 用户心智模型直观：点扩展按钮 attach 某个 tab
- 对 Chrome 新版 remote debugging attach 流的依赖更小

缺点：

- 安装麻烦
- 更新麻烦
- 对非技术用户门槛高
- 企业机器、受管设备、浏览器策略环境里更容易遇到扩展加载问题

### 本项结论

如果纯看“给用户上手的难度”，**直连更好**。

---

## 7.2 架构复杂度与维护成本

### Chrome DevTools 直连

优点：

- 少了 relay extension
- 少了 extension lifecycle
- 少了 service worker keepalive 逻辑
- 少了 daemon-to-extension 消息桥接
- 更少的自定义协议代码

缺点：

- 要跟着官方 Chrome MCP / Chrome attach 语义演进
- 受 Chrome 版本和官方行为变化影响更直接

### 插件 Relay

优点：

- 所有关键路径都在自己手里
- 可以按产品需要做深度定制

缺点：

- 组件更多：CLI / daemon / relay / extension / injected scripts
- 故障面更大
- 调试链路更长

当前仓库就是典型例子：

- daemon 起两个端口
- extension 维持 WS 连接
- MV3 worker 需要保活
- 真实动作又拆到 `chrome.scripting` 和 `chrome.debugger`

### 本项结论

如果你的目标是**尽量少维护浏览器底座**，**直连更优**。

---

## 7.3 用户授权与安全边界

### Chrome DevTools 直连

优点：

- 浏览器原生会显示授权 prompt
- attach 时有用户可见的 consent
- 会显示 “browser is being controlled” banner
- 用户更容易知道“现在浏览器被 agent 接管了”

缺点：

- 一旦 attach 到真实 profile，根据官方 README，MCP server 对该 profile 的**所有打开窗口**都有访问能力
- 这不是 tab 级细粒度授权，而更像 profile 级会话接管

### 插件 Relay

优点：

- OpenClaw 的 extension relay 至少是显式 attach 某个 tab
- tab 级控制边界更清晰

缺点：

- 安装扩展后，很多真实风险被藏进扩展权限里
- 用户不一定能持续感知什么时候 agent 在控制浏览器
- 当前仓库这种“当前活动 tab”模式，边界甚至比 OpenClaw extension relay 更模糊

### 本项结论

如果你要的是**浏览器原生可见的 consent UX**，直连更好。

如果你要的是**限制在被用户显式 attach 的 tab 上**，扩展 relay 更容易做细粒度边界。

---

## 7.4 功能能力面

### Chrome DevTools 直连

官方 `chrome-devtools-mcp` 能力面明显更广，除了基础浏览动作，还包括：

- input automation
- navigation
- emulation
- performance trace
- network inspection
- console / evaluate
- lighthouse audit
- screenshot / snapshot
- memory snapshot

这意味着它不只是“点网页”，更是“直接拿到 DevTools 能力”。

Chrome 官方博客还特别强调：

- 可以接管正在进行的 DevTools 调试会话
- 可以基于 Elements / Network panel 的上下文让 agent 继续分析

这点是扩展 relay 很难自然做到的。

### 插件 Relay

优点：

- 你可以自己扩展任意业务能力
- 可在浏览器侧加入你自己的特殊逻辑

当前仓库就是这样：

- 不只是通用 browser 操作
- 还叠加了 `flight.ts` 这种业务型抓取和聚合逻辑

缺点：

- 这些能力不是“官方 DevTools 能力”，而是你自己维护出来的

### 一个重要的反向限制

需要注意，**OpenClaw 的 existing-session 路线虽然底层更现代，但它通过 OpenClaw browser 封装暴露出来的能力，目前并不是完全没有限制**。

官方文档已经明确写出，existing-session 相比 managed browser path 仍然有限制，例如：

- 多个动作要求 snapshot refs，而不是 CSS selector
- `click` 只有左键
- `type` 不支持 `slowly=true`
- 一些动作不支持 per-call timeout override
- `select` 只支持单值
- 不支持一些 managed path 才有的功能，如 batch actions、PDF export、download interception、`responsebody`

所以这里要分清两层：

- **Chrome DevTools MCP 本身能力很强**
- **OpenClaw 的 existing-session 封装，目前在 OpenClaw browser tool 语义上仍有功能边界**

### 本项结论

- 如果你要**官方 DevTools 能力**：直连更强
- 如果你要**自己定义很重的浏览器业务抽象**：扩展 relay 仍有空间

---

## 7.5 稳定性与故障模式

### Chrome DevTools 直连

优点：

- 少一个扩展 relay hop
- 少一个 MV3 service worker 生命周期问题
- 少一个本地 relay 认证问题

缺点：

- 依赖 Chrome 版本、Chrome attach 机制、remote debugging 行为
- `autoConnect` 是相对新的能力
- issue tracker 里已经出现过长会话重连抖动、重复授权 prompt、macOS 默认 profile attach 兼容问题等案例

这类问题不能当作定论，但说明：

> 官方路线更短，不等于完全没有新稳定性问题。

### 插件 Relay

优点：

- 不依赖 Chrome 144+ 的新 attach UX
- 不需要浏览器侧 remote debugging 页面启用

缺点：

- 故障面更多
- extension / daemon / relay 任一环断掉都可能失败
- MV3 service worker suspend / reconnect 是长期维护点

### 本项结论

- **短链路复杂度**：直连更低
- **新机制成熟度风险**：直连仍需观察
- **自维护复杂度**：插件 relay 明显更高

---

## 7.6 反爬与“像真人”的维度

这一项最容易被误读，所以要分清楚。

### Chrome DevTools 直连

优点：

- 直接接到用户真实浏览器会话
- 复用真实登录态
- 复用真实标签页
- 避免单独安装扩展带来的扩展足迹

潜在收益：

- 对某些“新自动化浏览器”敏感的网站更友好

缺点：

- attach 后浏览器顶部会显示被自动化控制 banner
- remote debugging 本质上仍然是高权限调试通道
- 对真正的服务端风控、账号风控没有豁免

### 插件 Relay

优点：

- 同样是接真实浏览器，而不是新建 WebDriver browser
- 也能复用真实登录态

缺点：

- 安装了扩展，浏览器环境上多了一层扩展存在
- 当前仓库甚至会给 DOM 写 `data-da-ref`，留下页面可见痕迹

### 本项结论

如果只比较“重用真实浏览器 session”这个点，两者都优于“单独新起自动化浏览器”。

但如果比较“是否留下额外浏览器内集成痕迹”：

- **直连一般更干净**
- **扩展 relay 一般痕迹更多**

所以在“像真人”这件事上，**直连通常更占优**，但不是绝对免风控。

---

## 7.7 远程部署与跨机器场景

### Chrome DevTools 直连

优点：

- 支持 `--browserUrl`
- 支持 `--wsEndpoint`
- 可以连 remote CDP endpoint

缺点：

- 远程 CDP 暴露本身是高风险操作
- Chrome 官方 2025 年安全调整已经明确强调，默认 profile 的 remote debugging 要被收紧

### 插件 Relay

优点：

- OpenClaw relay 方案里，远程架构有 Gateway / node host / token 这一层治理能力
- 更适合在自己的代理 / 网关模型下做封装

缺点：

- 架构更重
- 运维更复杂

### 本项结论

如果你已经有成熟的 node host / gateway / private network 体系，relay 更容易融入现有控制平面。

如果你只是本机使用、想少折腾，直连更合适。

---

## 7.8 浏览器兼容性

### Chrome DevTools 直连

官方 README 明确写到：

- 官方支持的是 Google Chrome 和 Chrome for Testing
- 其他 Chromium 浏览器可能能用，但不保证

OpenClaw 文档虽然给了 Brave / Edge 的 `userDataDir` 示例，但那更多是“可尝试支持”，不是 Chrome 官方的强承诺。

### 插件 Relay

只要目标浏览器支持相应的扩展机制和 `chrome.debugger` 类能力，理论上更容易做 Chromium 家族兼容。

### 本项结论

如果你大量依赖 Brave / Edge / Chromium 变体，扩展 relay 的自主可控性更高。

---

## 7.9 隐私、遥测与合规

这一项很容易被忽略，但对企业环境很重要。

### Chrome DevTools MCP

官方 README 写得很明确：

- 默认收集 usage statistics
- 可用 `--no-usage-statistics` 关闭

如果你的环境对遥测敏感，这一点需要在接入时显式处理。

### 插件 Relay

你自己的 relay / extension 方案默认没有第三方官方遥测，但这取决于你自己怎么实现。

### 本项结论

如果你采用 Chrome DevTools MCP，建议默认：

- `--no-usage-statistics`
- 视场景决定是否 `--no-performance-crux`

---

## 8. 放回当前仓库，怎么理解这件事

## 8.1 当前仓库本质上属于哪一类

当前仓库非常明确属于 **插件 Relay / 自定义桥接** 路线。

核心特征是：

- 自己维护 daemon
- 自己维护 extension
- 自己维护 WebSocket 桥接协议
- 自己定义 snapshot / ref
- 自己决定 DOM 注入和 CDP 的混合策略

它的优势不在“最省事”，而在“完全可控”。

## 8.2 如果迁移到直连，你能得到什么

### 你会得到

- 少一个扩展安装流程
- 少一个 daemon-extension 桥接维护面
- 更接近官方 DevTools 能力
- 真实用户浏览器接管能力
- 更容易复用 live debugging / network / performance 能力

### 你会失去或需要重做

- 现有自定义 `snapshot` / ref 语义
- 现有 DOM 打标模型
- 现有自定义 fallback 流程
- 一部分基于 CSS selector 的直控习惯
- 当前业务逻辑对现有 browser backend 的耦合部分

## 8.3 最现实的迁移方式

如果你真要迁移，我不建议“一把梭重写”，而建议三步走：

### 第一步：抽象 browser backend 接口

把现在业务层依赖的浏览器动作先抽成统一接口，例如：

- `snapshot()`
- `click(ref|selector)`
- `type()`
- `fill()`
- `tabs()`
- `screenshot()`

让 `flight.ts` 这类业务层不再直接依赖当前 daemon / extension 实现。

### 第二步：新增 Chrome DevTools MCP adapter

保留现有插件 backend，同时增加：

- `current-extension-backend`
- `chrome-devtools-direct-backend`

这样可以双轨验证。

### 第三步：只在真实高价值场景切换

优先让：

- 登录态敏感
- 安装门槛敏感
- 需要真实浏览现场接管

的场景走 direct attach。

原本依赖自定义强控制能力的场景，先继续留在旧 backend。

---

## 9. 最终优缺点总结

## 9.1 Chrome DevTools 直连方案

### 优点

- 不需要安装浏览器扩展
- 架构更短，维护成本更低
- 复用真实浏览器会话和登录态
- 官方 Chrome / DevTools 团队维护
- 能拿到更强的 DevTools 能力面
- 更适合“人工 + agent”混合调试
- 通常比扩展 relay 更少额外浏览器内集成痕迹

### 缺点

- 不是完全零配置，仍需启用 remote debugging
- 需要用户授权 attach
- 依赖 Chrome 144+ live attach 能力
- 对真实 profile 的权限面更大，风险更高
- OpenClaw existing-session 目前能力并非完全等同于 managed browser
- 新机制仍可能有兼容性和稳定性边界

## 9.2 插件 Relay 方案

### 优点

- 边界更容易做到 tab 级 attach
- 不依赖 Chrome 144+ 新 attach 能力
- 更容易完全自定义控制逻辑
- 可与自家 gateway / node / auth 模型深度结合
- 对业务定制型浏览器自动化更灵活

### 缺点

- 安装和更新门槛高
- 组件更多，故障面更大
- 需要维护 MV3 生命周期和本地桥接
- 权限模型对用户更重
- 更容易留下扩展层面的集成痕迹
- 产品演进速度取决于你自己，不是官方能力面

---

## 10. 我的建议

### 如果你问的是“方向上该不该跟”

答案是：**该跟**。

因为从产品方向看，官方 Chrome DevTools MCP attach 路线明显更现代，也更符合未来 agent 浏览器控制的主流趋势：

- 少装扩展
- 直接接真实浏览器
- 基于官方 DevTools 能力面

### 如果你问的是“现在要不要立刻全量迁移”

答案是：**不要一刀切**。

更稳妥的策略是：

- 先把当前仓库的 browser backend 抽象出来
- 再加一个 direct attach backend
- 让真实任务跑 A/B

### 如果你问的是“最终长期方向应该是什么”

我的判断是：

> **浏览器底座走官方直连，自定义业务逻辑留在你自己的上层。**

也就是：

- 下层少造轮子，尽量用官方 Chrome DevTools MCP / CDP attach
- 上层保留你在机票查询、结果聚合、异常恢复、场景编排上的业务价值

这比继续长期维护一整套自定义 daemon + extension relay，更有长期收益。

---

## 11. 参考资料

### OpenClaw 官方文档

- Chrome Extension  
  <https://docs.openclaw.ai/tools/chrome-extension>
- Browser (OpenClaw-managed / existing-session)  
  <https://docs.openclaw.ai/tools/browser>

### Chrome / DevTools 官方资料

- Let your Coding Agent debug your browser session with Chrome DevTools MCP  
  <https://developer.chrome.com/blog/chrome-devtools-mcp-debug-your-browser-session>
- Changes to remote debugging switches to improve security  
  <https://developer.chrome.com/blog/remote-debugging-port>
- ChromeDevTools/chrome-devtools-mcp README  
  <https://github.com/ChromeDevTools/chrome-devtools-mcp>

### 额外的 issue tracker 证据

下面两条不是“官方承诺”，但能帮助理解当前成熟度边界：

- Long-running MCP sessions lose Chrome connection and trigger repeated approval prompts with `--autoConnect`  
  <https://github.com/ChromeDevTools/chrome-devtools-mcp/issues/1094>
- `autoConnect` fails against default Chrome profile on macOS after Chrome 136+ hardening  
  <https://github.com/ChromeDevTools/chrome-devtools-mcp/issues/1830>

### 当前仓库相关代码

- `cli-tools/src/browser-cli/server/daemon.ts`
- `plugins/chrome/background.js`
- `plugins/chrome/manifest.json`

