# 浏览器插件方案 vs Playwright 深度分析

## 1. 文档目的

这份文档专门解释本项目当前采用的“Chrome 扩展 + daemon + CLI”浏览器控制方案，与常见的 Playwright 方案到底有什么本质差异。

文档重点回答 4 个问题：

1. 浏览器插件方式和普通 Playwright 方式在技术架构上有什么不同。
2. 普通 Playwright 容易遇到的网站反爬问题，插件方式是否会遇到。
3. Chrome MV3 扩展的后台执行环境到底是什么，它和普通网页脚本、内容脚本有什么区别。
4. 通过 Chrome DevTools 协议发鼠标事件，为什么说“更像真实用户点击”，但又为什么不能简单理解成“完全等于真人”。

这份文档既写给第一次接手项目的人，也写给需要评估方案可靠性、维护成本、反爬风险和后续演进路线的研发。

---

## 2. 先说结论

### 2.1 一句话结论

本项目的插件方案，本质上不是“另一个 Playwright”，而是“让用户自己的 Chrome 成为执行器”。

它的核心优势不是测试能力更强，而是：

- 更接近用户真实浏览器环境
- 更容易复用真实登录态、Cookie、LocalStorage、浏览器指纹、扩展生态
- 对部分依赖真实浏览器状态的网站更友好

它的核心代价是：

- 可重复性、隔离性、可并发性、可测试性，都不如标准 Playwright
- 当前实现并不是所有操作都走高拟真路径
- 反爬问题并不会消失，只是从“启动和指纹层暴露”转为“行为、网络、账号、业务风控层暴露”

### 2.2 关于反爬的直接回答

如果问题是：

> “普通 Playwright 会被反爬，插件方式会不会也这样？”

答案是：

- 会，插件方式也会遇到反爬。
- 但它通常能避开一部分 Playwright 默认模式下的显性自动化特征。
- 它不能解决服务器侧风控、IP 风险、账号风险、请求频率、行为节奏、验证码、业务规则这几类问题。

更准确地说：

- **插件方式更擅长绕开“你是不是一个自动化新浏览器”的识别。**
- **它不擅长绕开“你这个账号 / IP / 行为是不是异常”的识别。**

### 2.3 总览对比表

| 维度 | 普通 Playwright | 本项目插件方案 |
| --- | --- | --- |
| 浏览器来源 | 自动化进程启动的新浏览器/上下文 | 用户当前真实 Chrome |
| 默认会话状态 | 常见为新 profile / 新 context | 直接复用现有 profile 和登录态 |
| 指纹自然度 | 默认偏自动化 | 默认更接近日常浏览器 |
| DOM 控制方式 | Playwright locator / protocol | `chrome.scripting` 注入 + `chrome.debugger` |
| 点击拟真度 | 取决于写法，默认已较强 | 当前仓库点击优先走 CDP，更强 |
| 输入拟真度 | 取决于写法和 API 选择 | 当前仓库多为 DOM synthetic input |
| 隔离与复现 | 强 | 弱 |
| 网络拦截 / tracing / CI | 强 | 弱 |
| 接管真实已登录现场 | 一般需要额外配置 | 天然擅长 |
| 反爬收益 | 可通过调优改善 | 更容易绕开“新自动化浏览器”识别，但不能绕开服务端风控 |

---

## 3. 本项目当前方案到底是什么

### 3.1 当前项目的控制链路

本项目不是直接从 CLI 操作 DOM，而是走一条桥接链路：

```mermaid
flowchart LR
  A["browser-cli"] -->|"HTTP 19223"| B["Node daemon"]
  B -->|"WebSocket 19222"| C["Chrome MV3 Extension Service Worker"]
  C -->|"chrome.scripting.executeScript / chrome.debugger"| D["当前活动标签页"]
  D --> E["目标网站"]
```

对应代码位置：

- daemon：`cli-tools/src/browser-cli/server/daemon.ts`
- CLI client：`cli-tools/src/browser-cli/websocket/client.ts`
- 扩展声明：`plugins/chrome/manifest.json`
- 扩展后台主逻辑：`plugins/chrome/background.js`

### 3.2 这套方案的本质

这套方案不是“在 Node 里启动一个新浏览器”。

它的本质是：

1. Chrome 扩展常驻在用户真实浏览器里。
2. daemon 作为本地桥接进程，把 CLI 命令转成扩展命令。
3. 扩展再用两种方式操作页面：
   - `chrome.scripting.executeScript()` 注入函数，直接读写 DOM
   - `chrome.debugger` 连接到标签页，发送 Chrome DevTools Protocol 命令

从架构上看，这更像“远程控制一个已经存在的浏览器”，而不是“创建一个自动化专用浏览器”。

---

## 4. 插件方案和普通 Playwright 的核心差异

## 4.1 控制入口不同

### Playwright

典型 Playwright 是：

- 由 Node / Python 进程启动浏览器
- 创建新的 browser / context / page
- 通过 Playwright 协议或 CDP 控制这个浏览器实例

它的强项是：

- 可重复
- 可并发
- 可隔离
- 可录制 trace
- 可做 CI

### 本项目插件方案

本项目是：

- 不负责启动一个新的自动化浏览器
- 直接接管用户当前 Chrome
- 让浏览器内的扩展承担执行端

它的强项是：

- 更接近真实用户现场
- 容易复用已登录状态
- 不需要重新构建完整会话

### 本质差异

最核心的差异不是 API 形态，而是**浏览器身份是谁的**：

- Playwright 默认控制的是“自动化创建出来的浏览器/上下文”
- 插件方案控制的是“用户自己已经在用的浏览器环境”

---

## 4.2 浏览器身份和指纹不同

### Playwright 默认模式

默认 Playwright 场景常见特征：

- 新 profile
- 新 context
- 常见于 headless 或自动化启动
- 很多站点会重点关注自动化痕迹

官方文档里也明确说明了几件事：

- Playwright `headless` 默认是 `true`
- Playwright 默认使用其支持的浏览器构建，而不一定是用户日常正在用的 Chrome
- Playwright 也可以切到 branded browser、headed mode、persistent profile，但这是额外配置，不是默认状态

### 插件方案

插件方案通常天然带有：

- 用户真实 Cookie
- 用户真实 LocalStorage / SessionStorage
- 用户真实 Service Worker / Cache
- 用户真实浏览器安装情况
- 用户真实字体、语言、插件、历史使用痕迹
- 用户真实窗口管理、标签页行为

这对很多反爬系统非常关键。

因为很多风控不是只看 `click()` 这一下，而是看：

- 这个浏览器是不是一个“刚出生”的环境
- 这个账号是不是在一个陌生 profile 上登录
- 这个浏览器有没有真实使用历史
- 这个用户过去有没有稳定使用记录

在这些维度上，插件方案通常天然比默认 Playwright 更像真人。

---

## 4.3 会话模型不同

### Playwright

Playwright 常见思路是：

- 一次任务，一个独立上下文
- 任务结束即可销毁
- 利于回归测试、并行执行、状态隔离

### 插件方案

插件方案常见思路是：

- 直接复用当前浏览器状态
- 标签页之间共享真实使用现场
- 更适合“接管当前会话继续做事”

这个差异非常重要：

- 如果目标是“稳定回归测试”，Playwright 更合适
- 如果目标是“接着人已经登录好的页面继续操作”，插件方案更合适

---

## 4.4 交互能力侧重点不同

### Playwright 更偏“测试与自动化框架”

Playwright 自带：

- actionability checks
- auto-wait
- locator 机制
- trace / video / screenshot
- route / request 拦截
- browser context 隔离
- 多浏览器一致性

这使它非常适合测试工程。

### 本项目插件方案更偏“浏览器现场控制”

本项目当前更像：

- 读取当前页面
- 生成 `snapshot + ref`
- 按 ref 点击 / 输入 / 滚动 / 截图
- 在真实会话里完成任务

它不是测试框架，而是浏览器执行底座。

---

## 4.5 Playwright 和插件方案不是绝对对立

这里要避免一个误区：

> “Playwright = 假，插件 = 真”

这不准确。

因为 Playwright 也可以做到更接近真实浏览器，例如：

- 使用系统安装的 Google Chrome
- headed 模式运行
- persistent profile
- 复用用户数据目录
- 甚至 connect over CDP 到已有浏览器

这样一来，它和插件方案的差距会明显缩小。

真正更准确的说法是：

- **默认 Playwright** 和 **当前插件方案** 差距很大
- **精调后的 Playwright** 和 **插件方案** 差距会缩小
- 但插件方案依然更天然地嵌在“用户自己的浏览器现场”里

---

## 5. 反爬视角下，两种方案到底差在哪

## 5.1 反爬不是一个点，而是五层

很多人讨论反爬时，只盯着 `navigator.webdriver`，这远远不够。

一个站点的风控通常至少会看 5 层：

1. **浏览器启动特征**
2. **前端 JS 指纹和自动化标志**
3. **页面交互真实性**
4. **网络与请求行为**
5. **账号、业务和风控画像**

下面分层看。

---

## 5.2 第一层：浏览器启动特征

### 普通 Playwright 的风险点

Playwright 默认更容易暴露在这层，原因包括：

- 自动化启动浏览器
- 可能使用 headless
- 可能使用专用自动化 profile
- 站点更容易看到“全新、干净、低历史痕迹”的环境

MDN 对 `navigator.webdriver` 的说明也提到，Chrome 在某些自动化标志下会把该值暴露为 `true`。

### 插件方案的情况

插件方案通常不需要重新以自动化方式拉起新的浏览器实例，而是复用用户当前正在运行的 Chrome。

这会带来两个现实收益：

- 少一层“浏览器是自动化新开的”信号
- 多一层“这是用户已有环境”的自然性

### 结论

在“浏览器是不是自动化启动的”这层，插件方案一般优于默认 Playwright。

---

## 5.3 第二层：前端 JS 指纹和自动化标志

### 普通 Playwright 的风险点

很多站点会看：

- `navigator.webdriver`
- 浏览器特征组合是否异常
- 权限、插件、字体、语言、UA、硬件并发等组合是否符合真实用户分布

默认 Playwright 更容易在这层被命中。

### 插件方案的情况

插件方案运行在用户真实 Chrome 中，天然继承真实环境特征。

这会降低“纯自动化浏览器”类规则的命中概率。

但要注意，这不等于完全隐身。

因为本项目当前实现里，扩展本身也留下了**可被页面观察到的痕迹**：

1. `snapshot` 会往真实 DOM 写入 `data-da-ref` 和 `data-deepagents_click_id`
2. 点击 fallback 路径会插入 `deepagents-click-style` 和 ripple 动画节点

对应代码位置：

- `plugins/chrome/background.js:13`
- `plugins/chrome/background.js:1450-1482`
- `plugins/chrome/background.js:753-760`

这意味着如果网站使用：

- `MutationObserver`
- DOM 审计
- 异常属性扫描

它是有机会感知到自动化痕迹的。

### 结论

- 插件方案降低了“浏览器整体自动化”的暴露
- 但当前仓库实现又引入了“页面 DOM 被扩展打标”的新痕迹

也就是说，这一层并不是单向更优，而是“换了一种暴露方式”。

---

## 5.4 第三层：页面交互真实性

这是最容易被误解的一层。

### Playwright 的问题

普通 Playwright 虽然也会做真实点击和输入，但很多人实际用法是：

- 强制 click
- dispatchEvent
- 直接 set value
- 跳过真实用户交互链路

这些写法很容易失真。

### 本项目插件方案的情况

本项目当前实现是“分动作讨论”，不是所有动作都一样：

#### 点击

点击优先走 `chrome.debugger + Input.dispatchMouseEvent`

代码路径：

- `performTrustedClick()`：`plugins/chrome/background.js:471-516`
- `clickElement()` 优先走 trusted click：`plugins/chrome/background.js:652-663`

这一条路径确实比 `element.click()` 更接近真实用户输入。

#### 输入

输入大多不是走浏览器输入子系统，而是走：

- `KeyboardEvent`
- `InputEvent`
- `document.execCommand`
- 直接改 value

代码位置：

- `inputTextAdvanced()`：`plugins/chrome/background.js:1839-2006`
- `pressKey()`：`plugins/chrome/background.js:2799-3053`

这些输入虽然对很多网站“够用”，但本质上仍然是 DOM 层模拟，不是统一的浏览器级键盘注入。

#### Shadow DOM 输入

本项目有专门的 `shadowDOMInput()`，说明它确实对复杂输入场景做了兼容。
但它仍然主要依赖注入脚本和 DOM 操作。

### 结论

这套插件方案的“拟真度”是分动作的：

- **点击：较强**
- **键盘与富文本输入：中等，且有明显 synthetic 痕迹**
- **复杂编辑器兼容：靠工程补丁，不是天然成立**

所以不能笼统地说“插件方式更像真人”。更准确的说法是：

> 当前仓库里，点击这条链路更像真人；输入这条链路并没有同等程度地提升。

---

## 5.5 第四层：网络和请求行为

这一层插件方案基本帮不了你太多。

网站服务端依然可以看见：

- 你的出口 IP
- 你的请求频率
- 你的访问时间分布
- 你的接口节奏
- 你的页面停留时间
- 你的账号切换模式

这些信息和“你是 Playwright 还是扩展”关系不大。

如果你：

- 批量扫页面
- 短时间查询大量结果
- 频繁触发同类搜索
- 多账号共用一套行为脚本

插件方案同样可能被拦。

### 结论

在服务端风控层，插件方案没有天然豁免权。

---

## 5.6 第五层：账号与业务画像

这一层很多时候比 `webdriver` 更致命。

平台真正关心的通常是：

- 这个账号是不是长期稳定在这个设备登录
- 这个账号最近行为是否异常
- 查询/点击/跳转路径是否符合正常业务逻辑
- 是否高频触发高价值页面

插件方案如果复用真实用户浏览器，确实会更像“这个老用户继续使用同一台设备”。

但如果你的自动化行为本身非常机械，例如：

- 固定节奏
- 固定延迟
- 精准中心点击
- 连续无停顿操作
- 不符合正常用户浏览路径

仍然会出问题。

本项目当前实现里就存在一些固定节奏特征：

- 点击前固定等待
- 输入按固定每字符延迟
- 目标点取元素中心点

这对“网站是否能测出异常行为”不是决定性因素，但确实会增加规则命中的概率。

---

## 5.7 一个实用判断：插件方式到底能帮你绕过哪些反爬

### 通常更有帮助的场景

- 站点对新 profile 很敏感
- 站点很依赖真实登录态和本地缓存
- 站点对默认自动化环境特征敏感
- 需要直接接管用户当前已登录标签页

### 帮助有限的场景

- 服务端强风控
- IP 信誉差
- 高频采集
- 验证码、短信、人机校验
- 账号画像已经异常

### 反而会引入新风险的场景

- 页面主动监控 DOM 异常属性
- 页面有 MutationObserver 检测 DOM 污染
- 页面对 synthetic keyboard/input event 很敏感

---

## 6. Chrome MV3 扩展后台执行环境，详细解释

## 6.1 先说结论

Chrome MV3 的“后台”不再是一个长期常驻、带 DOM 的 background page。

它现在是 **service worker**。

这意味着：

- 没有 `window`
- 没有 DOM
- 不是永久常驻
- 是事件驱动、按需唤醒
- 可能空闲后被挂起

官方文档明确说明，MV3 把 background context 移到了 service worker，按需运行。

### 为什么这件事重要

因为很多人会误以为：

> “background.js 就是个一直在后台跑的 JS 文件”

这在 MV3 里不准确。

它更像一个：

- 可以处理事件
- 可以调用扩展 API
- 但随时可能被 Chrome 回收

的后台控制器。

---

## 6.2 本项目里的 MV3 后台长什么样

扩展声明见：

`plugins/chrome/manifest.json`

关键配置：

```json
"background": {
  "service_worker": "background.js"
}
```

并且授予了这些关键权限：

- `scripting`
- `debugger`
- `alarms`
- `tabs`
- `activeTab`
- `downloads`

说明这个后台 worker 的职责不是简单通信，而是完整浏览器控制。

---

## 6.3 Service Worker 能做什么，不能做什么

### 能做的事

- 监听 `chrome.runtime` 事件
- 调用 `chrome.tabs`
- 调用 `chrome.scripting.executeScript`
- 调用 `chrome.debugger`
- 发网络请求
- 建 WebSocket
- 用 `chrome.alarms` 定时唤醒

### 不能直接做的事

- 不能直接访问页面 DOM
- 不能直接 `document.querySelector`
- 不能像网页脚本那样直接操作当前页面元素

所以本项目里所有真正访问 DOM 的事情，都必须再走一步：

> 由后台 worker 调用 `chrome.scripting.executeScript()`，把函数注入到页面里执行。

这就是为什么 `background.js` 里大量函数长成这种结构：

1. 先拿当前 tab
2. 调用 `chrome.scripting.executeScript`
3. 在注入函数里做 DOM 查找和操作
4. 把结果返回给 worker

---

## 6.4 本项目里后台 worker 的工作流

可以把它理解成两层：

### 第一层：控制层

也就是 service worker 自己。

负责：

- 建立到 daemon 的 WebSocket
- 收命令
- 路由 action
- 决定调用 `chrome.scripting` 还是 `chrome.debugger`
- 返回结果

对应代码：

- WebSocket 连接：`plugins/chrome/background.js:17-87`
- 命令路由：`plugins/chrome/background.js:115-180`

### 第二层：执行层

也就是被 `chrome.scripting.executeScript()` 注入到页面中的函数。

负责：

- 查 DOM
- 取元素 rect
- 滚动
- 聚焦
- 发 DOM 事件
- 读取文本 / HTML / 属性

这两层分工很重要：

- **service worker 是调度器**
- **页面注入函数才是真正碰 DOM 的执行器**

可以用下面这张时序图理解：

```mermaid
sequenceDiagram
  participant CLI as browser-cli
  participant D as daemon
  participant SW as MV3 Service Worker
  participant TAB as Current Tab
  participant SITE as Website

  CLI->>D: HTTP /command
  D->>SW: WebSocket message(action, params)
  SW->>SW: handleMessage(action)
  alt DOM 类操作
    SW->>TAB: chrome.scripting.executeScript(func, args)
    TAB->>SITE: 读写 DOM / 派发事件
    TAB-->>SW: result
  else 浏览器级操作
    SW->>TAB: chrome.debugger.attach
    SW->>TAB: CDP Input / Page commands
    TAB->>SITE: 浏览器输入/截图链路
    TAB-->>SW: result
    SW->>TAB: chrome.debugger.detach
  end
  SW-->>D: WebSocket response
  D-->>CLI: JSON result
```

---

## 6.5 为什么这个后台还要做“保活”

因为 MV3 service worker 不是永久活着的。

官方文档说明了几件与本项目直接相关的事：

- 扩展 service worker 空闲时可能被挂起
- Chrome 116 起，活跃 WebSocket 可以延长 worker 生命周期
- Chrome 118 起，活跃 `chrome.debugger` 会话也能帮助保持 worker 存活

本项目代码里做了两层保活：

1. 建 WebSocket 到 daemon
2. 用 `chrome.alarms` 每 0.4 分钟检查一次连接

对应代码：

- 初始化连接：`plugins/chrome/background.js:4194-4199`
- alarm 检查：`plugins/chrome/background.js:4215-4223`
- tabs 激活时检查连接：`plugins/chrome/background.js:4225-4230`

### 为什么即使有 WebSocket 还要 alarm

这是典型的“保险丝”写法。

因为理论上：

- WebSocket 活跃时可以延长生命周期

但现实里仍然可能出现：

- daemon 重启
- 网络瞬断
- browser / extension 状态异常
- worker 被恢复时连接已经丢失

所以代码里又加了 `chrome.alarms` 兜底重连。

---

## 6.6 这个后台环境和页面 JS 的关系

这里非常关键。

`chrome.scripting.executeScript()` 注入的脚本，默认运行在 **ISOLATED world**。

这意味着：

- 它可以读写 DOM
- 但它和页面自己的 JS 不是同一个变量世界
- 页面里的 JS 变量、闭包、对象，扩展脚本默认拿不到

官方文档把这种环境叫做 isolated world。

这会产生两个很实际的结果：

### 好处

- 页面不容易直接拿到扩展脚本里的变量
- 扩展逻辑不容易和页面 JS 污染到一起

### 限制

- 如果网站把关键状态放在页面 JS 运行时里，而不是 DOM 上，扩展未必能直接访问
- 某些高级框架交互，如果依赖页面主世界对象，扩展默认无法直接触达

不过要注意：

- 虽然 JS 世界隔离
- 但操作的是同一份 DOM

所以扩展脚本对真实 DOM 做的事情，页面是能感知到的。

例如：

- 改属性
- 插入节点
- 派发事件

页面上的 `MutationObserver`、事件监听器，依然可能看到结果。

这也是为什么本项目当前的 `data-da-ref` 打标是一种可被页面观测到的痕迹。

---

## 7. 什么叫“通过 Chrome DevTools 协议发鼠标事件，更像真实用户点击”

## 7.1 先区分三种点击

理解这一点，先把三种常见点击区分开。

### 第一种：`element.click()`

特点：

- 直接对某个 DOM 元素调用方法
- 目标元素是你先选中的
- 不经过真实坐标命中过程

适合：

- 表单按钮
- 简单页面逻辑

问题：

- 对依赖 pointer 事件链的网站不够真实
- 对 canvas / 地图 / 复杂拖拽控件通常不够

---

### 第二种：`dispatchEvent(new MouseEvent(...))`

特点：

- 也是对某个元素直接派发事件
- 可以补齐 `mousedown` / `mouseup` / `click`
- 仍然是 DOM 层 synthetic 事件

优点：

- 比单纯 `element.click()` 更完整

问题：

- 不是真实的浏览器输入管线
- 依赖你先找对目标元素
- 页面可以通过很多方式把它识别成脚本合成事件

---

### 第三种：CDP `Input.dispatchMouseEvent`

特点：

- 不是“对某个 DOM 节点发事件”
- 而是“向浏览器输入系统投递一个坐标事件”
- 浏览器再根据坐标做命中测试、路由事件

官方 CDP 文档对 `Input.dispatchMouseEvent` 的定义很直接：它是向页面派发鼠标事件，参数里包括：

- `type`
- `x`
- `y`
- `button`
- `buttons`
- `clickCount`
- `pointerType`

这件事的本质区别在于：

- `element.click()` 是“我已经知道要点谁，直接让它触发”
- `dispatchMouseEvent` 是“我把鼠标放到这个坐标，然后按下、抬起，让浏览器自己决定打到谁”

这就是“更像真实用户点击”的真正含义。

---

## 7.2 本项目里的 trusted click 是怎么做的

当前项目里，点击流程分两段：

### 第一步：先算坐标

先通过注入脚本找到目标元素，拿到中心点坐标：

- `resolveClickTarget()`

它会返回：

- `x`
- `y`
- 元素 tag
- 元素文本摘要

### 第二步：再走 CDP 点击

然后调用：

- `performTrustedClick(tabId, x, y)`

代码位置：

- `plugins/chrome/background.js:471-516`

这段代码会：

1. `chrome.debugger.attach({tabId})`
2. 发送 `Input.dispatchMouseEvent type=mouseMoved`
3. 发送 `Input.dispatchMouseEvent type=mousePressed`
4. 发送 `Input.dispatchMouseEvent type=mouseReleased`
5. `chrome.debugger.detach()`

也就是说，它是在浏览器输入协议层模拟了一次鼠标移动、按下、抬起。

---

## 7.3 为什么它更像真实点击

因为它至少比 DOM 级 click 多了几层真实语义：

### 1. 它是按坐标打到页面上的

网站如果有：

- 遮挡层
- 固定定位浮层
- 动态弹窗
- 命中区域很小的元素

浏览器会先做 hit-test。

这比“绕过坐标直接点 DOM 节点”更真实。

### 2. 它更接近浏览器原生输入管线

很多复杂前端并不是只监听 `click`，而是依赖：

- `pointerover`
- `pointerdown`
- `mousedown`
- focus 变化
- hover 状态
- compositing / hit-test 结果

CDP 输入更容易触发这些真实路径。

### 3. 某些站点会忽略不可信的直接 DOM 触发

有些站点对：

- synthetic event
- 直接 `element.click()`

兼容不好，甚至会刻意防御。

CDP 点击通常比这种纯 DOM 方法成功率更高。

---

## 7.4 但它为什么又“不等于真人”

这里最重要的技术纠偏是：

> CDP 鼠标事件是“浏览器级合成输入”，不是“操作系统硬件级真实鼠标”

也就是说，它已经比 DOM 级 click 更像人，但它仍然不是：

- 物理鼠标设备发出的硬件中断
- 操作系统窗口系统收到的真实用户轨迹
- 带有人类手部抖动和轨迹的连续移动

当前项目里的实现还有几个“明显不够人”的地方：

### 1. 没有真实轨迹

它直接把鼠标移到目标点，然后按下抬起。

没有：

- 曲线轨迹
- 加速度变化
- 微小抖动
- hover 停顿差异

### 2. 默认点击元素中心

当前实现主要取元素中心点。

人类不是每次都点几何中心。

### 3. 节奏较固定

很多延迟是工程固定值，不是自然分布。

### 4. 键盘输入没有同步走同等级别的浏览器输入通道

所以一个站点如果同时观察：

- 点击链路
- 输入链路
- 行为节奏

仍然可能看出异常。

---

## 7.5 本项目里“更像真人点击”只是点击路径，不是全链路都更像

这句话非常重要，单独强调一次：

当前项目只是在**点击**这件事上，优先用了更接近浏览器原生输入的方式。

但如果你的任务包含：

- 搜索框输入
- 富文本输入
- 内容编辑
- Enter 提交

当前实现更多还是靠 DOM 注入和 synthetic events。

所以从风控角度看，这个项目现在更准确的描述是：

> “点击链路高拟真，输入链路中拟真。”

而不是：

> “整个自动化都像真人。”

---

## 8. 本项目当前实现里，哪些点对反爬有帮助，哪些点反而是风险

## 8.1 有帮助的点

### 1. 真实 Chrome 环境

扩展运行在用户实际浏览器内，而不是默认自动化新实例。

### 2. 真实登录态复用

这对很多登录态敏感网站非常重要。

### 3. 点击优先走 debugger/CDP

相比纯 DOM click，更容易命中真实交互路径。

### 4. `snapshot + ref` 工作流更稳定

`snapshot` 让上层命令更偏结构化，而不是纯硬编码 selector。

这对复杂页面维护性更好。

### 5. 支持 open shadow root 遍历

当前 `snapshot`、点击、查找都显式递归了 open shadow roots。

这对新式 Web 组件页面是加分项。

---

## 8.2 风险点

### 1. `snapshot` 会污染页面 DOM

这是当前仓库里最容易被忽略、但很重要的风险。

在 `getSnapshot()` 中，代码会先清掉旧 ref，然后把新的 `data-da-ref` 和 `data-deepagents_click_id` 写回真实 DOM。

这意味着：

- 页面 JS 能看到这些属性
- MutationObserver 能观察到它们
- 风控脚本理论上可以把它识别成异常扩展行为

### 2. fallback 点击会插入可见痕迹

如果 trusted click 失败，会走脚本点击路径，还会注入视觉 ripple。

这在自动化调试时很好，但在对抗场景下是明显痕迹。

### 3. 输入链路大量依赖 synthetic events

包括：

- `KeyboardEvent`
- `InputEvent`
- `execCommand`

这些不是所有站点都接受，也不是所有风控都忽略。

### 4. 当前多数操作只针对 active tab

很多函数都使用：

```js
chrome.tabs.query({ active: true, currentWindow: true })
```

这意味着它天然偏“当前人工浏览现场”，不适合像 Playwright 那样稳定并发、多页、多上下文批处理。

### 5. 没有 Playwright 那样完整的 actionability / auto-wait

Playwright 在点击前会做：

- 可见性
- 稳定性
- 可接收事件
- 已启用

等检查。

本项目更多依赖自定义等待和页面经验逻辑。

这会影响稳定性。

### 6. open shadow root 可以进，closed shadow root 仍然不行

代码里是通过 `el.shadowRoot` 递归，这只对 open shadow root 有效。

如果目标站点把关键控件封在 closed shadow root 里，这套方案同样会遇到天然边界。

---

## 9. 如果目标是“尽量降低反爬风险”，怎么选方案

## 9.1 什么时候优先用插件方案

- 需要接管用户当前已登录浏览器
- 网站对新 profile / 新设备非常敏感
- 任务是少量、高价值、有人类监督的操作
- 页面高度依赖真实缓存、登录态、历史状态

## 9.2 什么时候优先用 Playwright

- 目标是稳定回归测试
- 目标是结构化爬取、批处理、并发执行
- 需要网络拦截、trace、HAR、上下文隔离
- 需要在 CI 里稳定重放

## 9.3 最现实的建议：混合架构

很多团队最后会落到混合方案：

- Playwright 负责标准化测试、批量抓取、可重复流程
- 浏览器插件负责高风险站点、真实登录态接管、人工协同场景

这通常比“全用一种技术赌到底”更现实。

---

## 10. 针对当前仓库，我的技术判断

### 10.1 如果你的目标是“更像真人”，当前仓库最值得保留的点

- 真实浏览器现场
- daemon 桥接设计
- `snapshot + ref`
- `chrome.debugger` 优先点击

### 10.2 如果你的目标是“进一步降低反爬风险”，当前仓库最该优先改的点

#### 第一优先级

- 不要把 ref 直接写进真实 DOM 属性

建议改为：

- 后台维护映射表
- 或注入侧维护内存映射
- 或最少做到“短生命周期、操作后清理”

#### 第二优先级

- 点击 fallback 去掉可见 ripple

调试效果可以保留为开发开关，不应默认启用。

#### 第三优先级

- 键盘输入增加更接近浏览器输入子系统的实现

否则整体拟真度会出现“点击像人、输入不像人”的断层。

#### 第四优先级

- 加入更自然的行为节奏模型

例如：

- 随机 hover 停顿
- 轨迹化鼠标移动
- 非中心点击偏移
- 输入速度分布而不是固定 delay

#### 第五优先级

- 补 iframe / 多 frame 更完整支持

当前很多逻辑默认主 frame + active tab，这对复杂站点不是最稳妥的实现。

---

## 11. 给非研发的简单理解

如果让非技术同学快速理解，可以这样说：

### Playwright 更像什么

更像“专门拉起一台自动化测试浏览器去跑脚本”。

### 这个插件方案更像什么

更像“让你自己正在用的 Chrome 装上一个遥控器，然后通过本地命令去控制它”。

### 为什么插件方式有时更不容易被拦

因为网站看到的不是一个刚新开的自动化浏览器，而更像是“这个用户自己的老浏览器在继续操作”。

### 为什么它也不是万能的

因为网站不只看浏览器长相，也看：

- 你的账号
- 你的 IP
- 你的操作频率
- 你的行为节奏

这些异常了，一样会触发风控。

---

## 12. 最终结论

### 12.1 技术结论

本项目采用的浏览器插件方案，相比普通 Playwright，最大的价值不在“功能更强”，而在“更接近真实用户浏览器现场”。

它在以下方面通常更优：

- 真实 profile
- 真实登录态
- 默认自动化痕迹更少
- 对某些高风控站点更友好

它在以下方面并不天然更优：

- 输入拟真度
- 反爬全链路对抗
- 工程稳定性
- 可测试性
- 可并发性

### 12.2 反爬结论

如果你问：

> “插件方式能不能解决 Playwright 被反爬的问题？”

更准确的回答是：

- **能缓解一部分默认 Playwright 的显性自动化问题**
- **不能解决服务端风控和业务风控问题**
- **当前仓库实现还带有自己的一些可检测痕迹**

### 12.3 对当前仓库的评价

这个项目的方向是对的，但当前实现更适合描述为：

> “基于真实 Chrome 的浏览器控制底座，点击链路高拟真，输入链路中拟真，整体仍存在若干页面侧可观测痕迹。”

如果后续要继续往“高隐蔽、高成功率”方向演进，最重要的事情不是继续堆命令，而是先治理：

- DOM 打标痕迹
- fallback 视觉痕迹
- synthetic input 路径
- 固定节奏行为

---

## 13. 参考资料

### 本仓库代码

- `plugins/chrome/manifest.json`
- `plugins/chrome/background.js`
- `cli-tools/src/browser-cli/server/daemon.ts`
- `cli-tools/src/browser-cli/websocket/client.ts`

### 官方资料

- Chrome Extensions MV3 service worker lifecycle  
  <https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle>
- Chrome `chrome.debugger` API  
  <https://developer.chrome.com/docs/extensions/reference/api/debugger>
- Chrome `chrome.scripting` API  
  <https://developer.chrome.com/docs/extensions/reference/api/scripting>
- Chrome content scripts / isolated worlds  
  <https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts>
- Chrome DevTools Protocol `Input.dispatchMouseEvent`  
  <https://chromedevtools.github.io/devtools-protocol/tot/Input/>
- Playwright input actions  
  <https://playwright.dev/docs/input>
- Playwright actionability / auto-waiting  
  <https://playwright.dev/docs/actionability>
- Playwright browsers / headless / branded browser / persistent usage相关说明  
  <https://playwright.dev/docs/browsers>
- MDN `navigator.webdriver`  
  <https://developer.mozilla.org/en-US/docs/Web/API/Navigator/webdriver>
