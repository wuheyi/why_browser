const { app, Menu, session } = require('electron');

const { ActionExecutor } = require('./main/actionExecutor');
const { ActionQueue } = require('./main/actionQueue');
const { buildPaths, parseArgs, normalizeUrl } = require('./main/config');
const { CdpInput } = require('./main/cdpInput');
const { ControlServer } = require('./main/controlServer');
const { PolicyManager } = require('./main/policyManager');
const { installBundledCli, installBundledSkill } = require('./main/skillInstaller');
const { TabManager } = require('./main/tabManager');
const { TraceRecorder } = require('./main/traceRecorder');
const { UIWindow } = require('./main/uiWindow');

const config = parseArgs(process.argv.slice(app.isPackaged ? 1 : 2));
const paths = buildPaths(config);
const startedAt = new Date().toISOString();

app.setName('Why Browser');
app.setPath('userData', paths.profileRoot);
app.commandLine.appendSwitch('disable-features', 'GlobalMediaControls');
app.commandLine.appendSwitch('disable-background-networking');

let uiWindow = null;
let tabManager = null;
let actionExecutor = null;
let actionQueue = null;
let controlServer = null;
let traceRecorder = null;
let cdpInput = null;
let bundledSkill = null;
let bundledCli = null;
let syntheticDepth = 0;
let lastUiState = null;
const IMMEDIATE_ACTIONS = new Set([
  'agentPause',
  'agentResume',
  'agentAttention',
  'agentClearAttention',
  'agentTakeover',
  'agentHandoff'
]);

function installApplicationMenu() {
  const editMenu = {
    label: '编辑',
    submenu: [
      { label: '撤销', role: 'undo' },
      { label: '重做', role: 'redo' },
      { type: 'separator' },
      { label: '剪切', role: 'cut' },
      { label: '复制', role: 'copy' },
      { label: '粘贴', role: 'paste' },
      { label: '全选', role: 'selectAll' }
    ]
  };
  const viewMenu = {
    label: '视图',
    submenu: [
      { label: '刷新', role: 'reload' },
      { label: '开发者工具', role: 'toggleDevTools' },
      { type: 'separator' },
      { label: '实际大小', role: 'resetZoom' },
      { label: '放大', role: 'zoomIn' },
      { label: '缩小', role: 'zoomOut' },
      { type: 'separator' },
      { label: '进入全屏', role: 'togglefullscreen' }
    ]
  };
  const windowMenu = {
    label: '窗口',
    submenu: [
      { label: '最小化', role: 'minimize' },
      { label: '缩放', role: 'zoom' },
      { label: '关闭窗口', role: 'close' }
    ]
  };
  const template = process.platform === 'darwin'
    ? [
        {
          label: 'Why Browser',
          submenu: [
            { label: '关于 Why Browser', role: 'about' },
            { type: 'separator' },
            { label: '隐藏 Why Browser', role: 'hide' },
            { label: '隐藏其他', role: 'hideOthers' },
            { label: '全部显示', role: 'unhide' },
            { type: 'separator' },
            { label: '退出 Why Browser', role: 'quit' }
          ]
        },
        { label: '文件', submenu: [{ label: '关闭窗口', role: 'close' }] },
        editMenu,
        viewMenu,
        windowMenu
      ]
    : [
        { label: '文件', submenu: [{ label: '退出', role: 'quit' }] },
        editMenu,
        viewMenu,
        windowMenu
      ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function baseRuntimeState() {
  const executorStatus = actionExecutor?.status() || {};
  const queueStatus = actionQueue?.status() || {};
  const tabStatus = tabManager?.status() || {};
  return {
    running: true,
    backend: 'agent-browser',
    runtimeConnected: Boolean(tabStatus.activeWebContentsId),
    browserPid: process.pid,
    controlPort: config.controlPort,
    profile: config.profile,
    profilePath: paths.profileRoot,
    ephemeral: config.ephemeral,
    locked: executorStatus.locked === true,
    paused: executorStatus.paused === true,
    controlMode: executorStatus.controlMode || 'user',
    currentAction: executorStatus.currentAction || null,
    attention: executorStatus.attention || null,
    userControl: executorStatus.userControl || tabStatus.userTakeover || null,
    activeWebContentsId: tabStatus.activeWebContentsId || null,
    activeTab: tabStatus.activeTab || null,
    tabs: tabStatus.tabs || [],
    queue: queueStatus,
    lastAction: queueStatus.lastAction || null,
    startedAt,
    trace: traceRecorder?.status() || null
  };
}

function getStatus() {
  return baseRuntimeState();
}

function publishState() {
  if (!uiWindow) return;
  const state = {
    runtime: baseRuntimeState(),
    tabs: tabManager?.listTabs() || [],
    activeTab: tabManager?.status().activeTab || null,
    traceRecent: traceRecorder?.status().recent || []
  };
  lastUiState = state;
  uiWindow.sendState(state);
}

async function shutdown() {
  try {
    controlServer?.stop();
  } catch {
    // ignore shutdown cleanup failures
  }
  try {
    tabManager?.closeAll();
  } catch {
    // ignore shutdown cleanup failures
  }
  app.quit();
}

function handleUiCommand(type, payload = {}) {
  if (!tabManager || !actionExecutor) return;
  const run = async () => {
    switch (type) {
      case 'navigate':
        tabManager.navigate(normalizeUrl(payload.url));
        break;
      case 'back':
        tabManager.back();
        break;
      case 'forward':
        tabManager.forward();
        break;
      case 'reload':
        tabManager.reload();
        break;
      case 'newTab':
        tabManager.createTab(payload.url || 'about:blank');
        break;
      case 'switchTab':
        if (payload.logicalTabId) tabManager.activateTab(payload.logicalTabId);
        else tabManager.switchTabByIndex(payload.index);
        break;
      case 'closeTab':
        tabManager.closeTab(payload.index);
        break;
      case 'pause':
        await actionExecutor.execute('agentPause');
        break;
      case 'resume':
        await actionExecutor.execute('agentResume');
        break;
      case 'takeover':
        await actionExecutor.execute('agentTakeover', { source: 'toolbar', silent: true });
        break;
      case 'handoff':
        await actionExecutor.execute('agentHandoff', { source: 'toolbar' });
        break;
      case 'restartTab':
        tabManager.restartActiveTab();
        break;
      case 'stop':
        await shutdown();
        break;
      default:
        break;
    }
    publishState();
  };
  run().catch((error) => {
    traceRecorder?.record({
      type: 'ui:error',
      command: type,
      error: error instanceof Error ? error.message : String(error)
    });
    publishState();
  });
}

function bindDownloadPolicy(policyManager) {
  const guarded = new WeakSet();
  const guardSession = (targetSession) => {
    if (!targetSession || guarded.has(targetSession)) return;
    guarded.add(targetSession);
    targetSession.on('will-download', (event, item) => {
      const policy = policyManager.validateDownload(item.getURL());
      if (!policy.allowed) {
        event.preventDefault();
        traceRecorder?.record({ type: 'policy:block-download', url: item.getURL(), reason: policy.reason });
      }
    });
  };

  guardSession(session.defaultSession);
  app.on('web-contents-created', (_event, contents) => {
    guardSession(contents.session);
  });
}

app.whenReady().then(async () => {
  installApplicationMenu();
  bundledCli = installBundledCli({ app });
  bundledSkill = installBundledSkill({ app });
  if (bundledSkill) bundledSkill.cli = bundledCli;
  const policyManager = new PolicyManager();
  traceRecorder = new TraceRecorder({ tracesDir: paths.tracesDir });
  bindDownloadPolicy(policyManager);

  uiWindow = new UIWindow({ config, paths, bundledSkill });
  await uiWindow.create();

  cdpInput = new CdpInput({
    onSyntheticDepthChange: (depth) => {
      syntheticDepth = depth;
    }
  });

  tabManager = new TabManager({
    uiWindow,
    config,
    policyManager,
    isInputLocked: () => actionExecutor?.status().locked === true,
    isSyntheticInput: () => syntheticDepth > 0
  });

  actionExecutor = new ActionExecutor({
    tabManager,
    uiWindow,
    cdpInput,
    traceRecorder
  });

  actionQueue = new ActionQueue({
    run: (action, params, item) => actionExecutor.execute(action, params, item),
    onChange: () => publishState()
  });

  uiWindow.on('layout', (bounds) => {
    tabManager.setPageBounds(bounds);
    publishState();
  });
  uiWindow.on('ui-command', handleUiCommand);
  tabManager.on('change', publishState);
  tabManager.on('user-event', (entry) => {
    actionExecutor.recordUserEvent(entry);
    publishState();
  });

  tabManager.createTab(normalizeUrl(config.url || 'about:blank'));
  await actionExecutor.startUserTakeover({ source: 'startup', reason: 'default_user_control', silent: true });

  controlServer = new ControlServer({
    config,
    getStatus,
    executeCommand: (action, params) => {
      if (IMMEDIATE_ACTIONS.has(action)) {
        if (action === 'agentTakeover') {
          actionQueue.clearPending('用户已接管 Why Browser，AI 队列已暂停');
        }
        return actionExecutor.execute(action, params).then((result) => {
          publishState();
          return result;
        });
      }
      return actionQueue.enqueue(action, params);
    },
    cancel: () => {
      actionQueue.clearPending('Cancelled by Why Browser control API');
      publishState();
      return { success: true, queue: actionQueue.status() };
    },
    restartTab: () => {
      const result = tabManager.restartActiveTab();
      publishState();
      return result;
    },
    shutdown,
    traceRecorder
  });
  controlServer.start();

  traceRecorder.record({
    type: 'runtime:start',
    profile: config.profile,
    profilePath: paths.profileRoot,
    controlPort: config.controlPort
  });
  publishState();

  if (lastUiState) uiWindow.sendState(lastUiState);
}).catch((error) => {
  console.error('Failed to start Why Browser:', error instanceof Error ? error.message : String(error));
  process.exit(1);
});

app.on('before-quit', () => {
  try {
    controlServer?.stop();
  } catch {
    // ignore shutdown cleanup failures
  }
});

app.on('window-all-closed', () => {
  app.quit();
});
