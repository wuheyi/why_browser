const bridge = window.agentBridge;

let config = null;
let latestState = null;

const pageStage = document.getElementById('pageStage');
const startPanel = document.getElementById('startPanel');
const tabStrip = document.getElementById('tabStrip');
const addressForm = document.getElementById('addressForm');
const addressInput = document.getElementById('addressInput');
const startForm = document.getElementById('startForm');
const startInput = document.getElementById('startInput');
const backBtn = document.getElementById('backBtn');
const forwardBtn = document.getElementById('forwardBtn');
const reloadBtn = document.getElementById('reloadBtn');
const newTabBtn = document.getElementById('newTabBtn');
const takeoverBtn = document.getElementById('takeoverBtn');
const stopBtn = document.getElementById('stopBtn');
const statusPill = document.getElementById('statusPill');
const statusText = document.getElementById('statusText');
const attentionBanner = document.getElementById('attentionBanner');
const attentionTitle = document.getElementById('attentionTitle');
const attentionMessage = document.getElementById('attentionMessage');
const attentionResumeBtn = document.getElementById('attentionResumeBtn');
const drawer = document.getElementById('drawer');
const drawerCloseBtn = document.getElementById('drawerCloseBtn');
const runtimeLabel = document.getElementById('runtimeLabel');
const metricAction = document.getElementById('metricAction');
const metricQueue = document.getElementById('metricQueue');
const metricUserEvents = document.getElementById('metricUserEvents');
const metricTab = document.getElementById('metricTab');
const metricPort = document.getElementById('metricPort');
const traceList = document.getElementById('traceList');
const skillInstallText = document.getElementById('skillInstallText');
const copySkillBtn = document.getElementById('copySkillBtn');

function normalizeUrl(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return 'about:blank';
  if (/^(about|https?):/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function sendLayout() {
  const rect = pageStage.getBoundingClientRect();
  bridge.sendLayout({
    pageRect: {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height
    }
  });
}

function activeTab() {
  return latestState?.activeTab || null;
}

function send(type, payload = {}) {
  bridge.sendUiCommand(type, payload);
}

function formatTabTitle(tab) {
  const title = String(tab?.title || '').trim();
  const url = String(tab?.url || '').trim();
  if (!title || title === 'about:blank') return url === 'about:blank' || !url ? '空白页' : url;
  return title;
}

function formatActionName(action) {
  const labels = {
    snapshot: '读取页面',
    click: '点击',
    dblclick: '双击',
    hover: '悬停',
    drag: '拖拽',
    fill: '填写',
    type: '输入',
    inputText: '输入文本',
    focus: '聚焦',
    select: '选择',
    check: '勾选',
    uncheck: '取消勾选',
    press: '按键',
    keydown: '按下按键',
    keyup: '松开按键',
    scroll: '滚动',
    scrollIntoView: '滚动到元素',
    wait: '等待',
    navigate: '打开网页',
    back: '后退',
    forward: '前进',
    reload: '刷新',
    newTab: '新建标签页',
    switchTab: '切换标签页',
    closeTab: '关闭标签页',
    getTabs: '读取标签页',
    getPageInfo: '读取页面信息',
    getText: '读取文本',
    getValue: '读取输入值',
    getHtml: '读取源码',
    getAttr: '读取属性',
    getCount: '统计元素',
    getBox: '读取位置',
    isVisible: '检查可见性',
    screenshot: '截图',
    'action:start': '开始动作',
    'action:end': '完成动作',
    'action:error': '动作失败',
    'attention:required': '需要用户处理',
    'takeover:start': '用户接管',
    'takeover:end': '交还 AI',
    'user:event': '用户操作',
    'runtime:start': '启动运行时',
    'policy:block-download': '拦截下载'
  };
  return labels[action] || action || '事件';
}

function renderAttention(attention) {
  const visible = Boolean(attention && typeof attention === 'object');
  attentionBanner.classList.toggle('visible', visible);
  attentionBanner.setAttribute('aria-hidden', visible ? 'false' : 'true');
  if (!visible) return;

  attentionBanner.classList.toggle('danger', attention.level === 'danger');
  attentionTitle.textContent = attention.title || '需要你处理';
  attentionMessage.textContent = attention.message || '请在当前页面完成操作后继续。';
  attentionResumeBtn.textContent = attention.type === 'user_takeover'
    ? '交还 AI'
    : '我已完成，继续';
}

function renderTabs(tabs = []) {
  tabStrip.textContent = '';
  const fragment = document.createDocumentFragment();
  for (const tab of tabs) {
    const tabTitle = formatTabTitle(tab);
    const button = document.createElement('button');
    button.className = `tab${tab.active ? ' active' : ''}${tab.loading ? ' loading' : ''}`;
    button.type = 'button';
    button.title = tabTitle;
    button.addEventListener('click', () => send('switchTab', { logicalTabId: tab.logicalTabId, index: tab.index }));

    const title = document.createElement('span');
    title.className = 'tab-title';
    title.textContent = tabTitle;
    const indicator = document.createElement('span');
    indicator.className = 'tab-indicator';

    const close = document.createElement('button');
    close.className = 'tab-close';
    close.type = 'button';
    close.title = '关闭标签页';
    close.textContent = '×';
    close.addEventListener('click', (event) => {
      event.stopPropagation();
      send('closeTab', { index: tab.index });
    });

    button.append(indicator, title, close);
    fragment.appendChild(button);
  }
  tabStrip.appendChild(fragment);
}

function renderStatus(runtime = {}) {
  const paused = runtime.paused === true;
  const locked = runtime.locked === true;
  const connected = runtime.runtimeConnected === true;
  const attention = runtime.attention && typeof runtime.attention === 'object' ? runtime.attention : null;
  const userControl = runtime.userControl && typeof runtime.userControl === 'object' ? runtime.userControl : null;
  const userTakingOver = userControl?.active === true;
  statusPill.classList.toggle('paused', paused);
  statusPill.classList.toggle('locked', locked);
  statusPill.classList.toggle('offline', !connected);
  statusPill.classList.toggle('attention', Boolean(attention));
  statusPill.classList.toggle('takeover', userTakingOver);
  statusText.textContent = attention
    ? (attention.shortLabel || '需处理')
    : paused ? '已暂停' : locked ? formatActionName(runtime.currentAction) : connected ? '就绪' : '离线';
  takeoverBtn.textContent = userTakingOver ? '取消接管' : '接管';
  takeoverBtn.title = userTakingOver ? '取消接管并交还给 AI' : '暂停 AI，接管当前页面操作';
  takeoverBtn.classList.toggle('active', userTakingOver);
  takeoverBtn.classList.toggle('armed', locked && !userTakingOver);
  takeoverBtn.disabled = !connected;

  runtimeLabel.textContent = connected
    ? attention
      ? `${attention.title || '需要你处理'} · ${runtime.profile || '默认会话'}`
      : `${runtime.profile || '默认会话'} · 进程 ${runtime.browserPid || '-'}`
    : '运行时未连接';
  metricAction.textContent = attention
    ? (attention.title || '需要你处理')
    : runtime.currentAction || runtime.lastAction?.action
    ? formatActionName(runtime.currentAction || runtime.lastAction?.action)
    : '无';
  metricQueue.textContent = String(runtime.queue?.length || 0);
  metricUserEvents.textContent = String(userControl?.eventCount || userControl?.lastResult?.eventCount || 0);
  metricTab.textContent = runtime.activeTab?.index !== undefined ? `#${runtime.activeTab.index}` : '-';
  metricPort.textContent = String(runtime.controlPort || '-');
  renderAttention(attention);
}

function renderTrace(items = []) {
  traceList.textContent = '';
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'log-empty';
    empty.textContent = '暂无动作记录';
    traceList.appendChild(empty);
    return;
  }
  const fragment = document.createDocumentFragment();
  for (const entry of items.slice(0, 12)) {
    const row = document.createElement('div');
    row.className = 'log-row';
    const kind = document.createElement('span');
    kind.className = 'log-kind';
    kind.textContent = formatActionName(entry.action || entry.type || '事件');
    const meta = document.createElement('span');
    meta.className = 'log-meta';
    const time = entry.at ? new Date(entry.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
    meta.textContent = entry.error ? `${time} · ${entry.error}` : time;
    row.append(kind, meta);
    fragment.appendChild(row);
  }
  traceList.appendChild(fragment);
}

function renderState(state) {
  latestState = state || {};
  const runtime = latestState.runtime || {};
  const tabs = latestState.tabs || [];
  renderTabs(tabs);
  renderStatus(runtime);
  renderTrace(latestState.traceRecent || []);

  const tab = activeTab();
  if (document.activeElement !== addressInput) {
    addressInput.value = tab?.url || config?.initialUrl || 'about:blank';
  }
  const isBlank = !tab || tab.url === 'about:blank';
  startPanel.classList.toggle('visible', isBlank);
  if (isBlank) startInput.value = '';
}

function openUrl(value) {
  const url = normalizeUrl(value);
  send('navigate', { url });
  addressInput.value = url;
}

function renderSkillInstall(skill = {}) {
  const instruction = skill.instruction || '将 ~/.browser-use-cli/skills/browser-cli 目录的这个 skill 安装到 Codex 或者 Claude Code 之类的智能体工具中。';
  skillInstallText.value = instruction;
  skillInstallText.title = instruction;
}

function selectAddressInput() {
  requestAnimationFrame(() => {
    addressInput.select();
  });
}

function selectSkillInstallText() {
  requestAnimationFrame(() => {
    skillInstallText.focus();
    skillInstallText.select();
  });
}

addressInput.addEventListener('focus', selectAddressInput);
addressInput.addEventListener('click', selectAddressInput);
addressInput.addEventListener('mouseup', (event) => {
  event.preventDefault();
  selectAddressInput();
});

addressForm.addEventListener('submit', (event) => {
  event.preventDefault();
  openUrl(addressInput.value);
});

startForm.addEventListener('submit', (event) => {
  event.preventDefault();
  openUrl(startInput.value);
});

skillInstallText.addEventListener('focus', selectSkillInstallText);
skillInstallText.addEventListener('click', selectSkillInstallText);
copySkillBtn.addEventListener('click', async () => {
  const text = skillInstallText.value;
  const original = copySkillBtn.textContent;
  try {
    await bridge.copyText(text);
    copySkillBtn.textContent = '已复制';
    setTimeout(() => {
      copySkillBtn.textContent = original;
    }, 1300);
  } catch {
    selectSkillInstallText();
  }
});

backBtn.addEventListener('click', () => send('back'));
forwardBtn.addEventListener('click', () => send('forward'));
reloadBtn.addEventListener('click', () => send('reload'));
newTabBtn.addEventListener('click', () => send('newTab'));
takeoverBtn.addEventListener('click', () => {
  const active = latestState?.runtime?.userControl?.active === true;
  send(active ? 'handoff' : 'takeover');
});
attentionResumeBtn.addEventListener('click', () => {
  const active = latestState?.runtime?.userControl?.active === true;
  send(active ? 'handoff' : 'resume');
});
stopBtn.addEventListener('click', () => send('stop'));
statusPill.addEventListener('click', () => drawer.classList.toggle('open'));
drawerCloseBtn.addEventListener('click', () => drawer.classList.remove('open'));

new ResizeObserver(sendLayout).observe(pageStage);
window.addEventListener('resize', sendLayout);

bridge.onUiState(renderState);

(async function boot() {
  config = await bridge.getConfig();
  addressInput.value = config.initialUrl || 'about:blank';
  renderSkillInstall(config.skill || {});
  sendLayout();
})();
