const { WebContentsView, ipcMain } = require('electron');
const { EventEmitter } = require('node:events');
const path = require('node:path');
const { normalizeUrl } = require('./config');

class TabManager extends EventEmitter {
  constructor({ uiWindow, config, policyManager, isInputLocked, isSyntheticInput }) {
    super();
    this.uiWindow = uiWindow;
    this.config = config;
    this.policyManager = policyManager;
    this.isInputLocked = isInputLocked;
    this.isSyntheticInput = isSyntheticInput;
    this.tabs = new Map();
    this.seq = 0;
    this.activeTabId = null;
    this.pageBounds = uiWindow.pageBounds;
    this.userTakeoverActive = false;
    this.userTakeoverStartedAt = null;
    this.userTakeoverStartMeta = null;
    this.userTakeoverAttention = null;
    this.userTakeoverEvents = [];
    this.lastUserTakeoverResult = null;
    this.partition = this.config.ephemeral
      ? `agent-${this.config.profile}-${Date.now()}`
      : `persist:agent-${this.config.profile}`;
    this.bindUserEventIpc();
  }

  createTab(url = 'about:blank', { activate = true } = {}) {
    const normalized = normalizeUrl(url);
    const policy = this.policyManager.validateNavigation(normalized);
    if (!policy.allowed) return { success: false, error: policy.reason };

    const id = `tab-${++this.seq}`;
    const view = new WebContentsView({
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        partition: this.partition,
        preload: path.join(__dirname, '..', 'pagePreload.js')
      }
    });
    view.setBounds(this.pageBounds);
    view.setVisible(false);

    const tab = {
      id,
      view,
      webContents: view.webContents,
      title: 'New tab',
      url: normalized,
      loading: false,
      crashed: false,
      lastError: null,
      createdAt: new Date().toISOString()
    };
    this.tabs.set(id, tab);
    this.uiWindow.getWindow().contentView.addChildView(view);
    this.bindTabEvents(tab);

    tab.webContents.loadURL(normalized).catch((error) => {
      tab.lastError = error.message;
      this.emitChange();
    });

    if (activate) this.activateTab(id);
    else this.emitChange();
    return this.serializeTab(tab);
  }

  bindTabEvents(tab) {
    const wc = tab.webContents;
    wc.setWindowOpenHandler(({ url }) => {
      this.createTab(url, { activate: true });
      return { action: 'deny' };
    });

    wc.on('will-navigate', (event, url) => {
      const policy = this.policyManager.validateNavigation(url);
      if (!policy.allowed) {
        event.preventDefault();
        tab.lastError = policy.reason;
        this.emitChange();
      }
    });

    wc.on('before-input-event', (event, input) => {
      if (this.isInputLocked() && !this.isSyntheticInput()) {
        event.preventDefault();
        return;
      }
      if (this.userTakeoverActive && !this.isSyntheticInput() && input?.type === 'keyDown') {
        this.recordUserEvent(tab, {
          type: 'key',
          key: input.key && input.key.length === 1 ? '字符输入' : input.key,
          url: wc.getURL(),
          title: wc.getTitle()
        });
      }
    });

    wc.on('page-title-updated', (_event, title) => {
      tab.title = title || tab.title;
      this.emitChange();
    });
    wc.on('did-start-loading', () => {
      tab.loading = true;
      this.updateActiveVisibility();
      this.emitChange();
    });
    wc.on('did-stop-loading', () => {
      tab.loading = false;
      tab.title = wc.getTitle() || tab.title;
      tab.url = wc.getURL() || tab.url;
      this.updateActiveVisibility();
      this.emitChange();
    });
    wc.on('did-finish-load', () => {
      tab.loading = false;
      tab.title = wc.getTitle() || tab.title;
      tab.url = wc.getURL() || tab.url;
      if (this.userTakeoverActive) {
        wc.send('why-browser:user-takeover-state', { active: true, attention: this.userTakeoverAttention });
      }
      this.updateActiveVisibility();
      this.emitChange();
    });
    wc.on('did-navigate', (_event, url) => {
      tab.url = url || wc.getURL() || tab.url;
      if (this.userTakeoverActive) {
        this.recordUserEvent(tab, { type: 'navigate', url: tab.url, title: wc.getTitle() });
      }
      this.updateActiveVisibility();
      this.emitChange();
    });
    wc.on('did-navigate-in-page', (_event, url) => {
      tab.url = url || wc.getURL() || tab.url;
      if (this.userTakeoverActive) {
        this.recordUserEvent(tab, { type: 'route-change', url: tab.url, title: wc.getTitle() });
      }
      this.updateActiveVisibility();
      this.emitChange();
    });
    wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (isMainFrame) {
        tab.loading = false;
        tab.lastError = `${errorCode}: ${errorDescription}`;
        tab.url = validatedURL || tab.url;
        this.emitChange();
      }
    });
    wc.on('render-process-gone', (_event, details) => {
      tab.crashed = true;
      tab.lastError = details.reason;
      this.emitChange();
    });
  }

  bindUserEventIpc() {
    ipcMain.on('why-browser:user-event', (event, payload) => {
      if (!this.userTakeoverActive) return;
      const tab = [...this.tabs.values()].find((item) => item.webContents.id === event.sender.id);
      if (!tab) return;
      this.recordUserEvent(tab, payload || {});
    });
  }

  compactUserEvent(entry) {
    const target = entry.target && typeof entry.target === 'object' ? entry.target : {};
    const targetText = target.text || target.name || target.hint || target.tag || '';
    const labels = {
      click: '点击',
      input: '输入',
      change: '变更',
      submit: '提交',
      key: '按键',
      scroll: '滚动',
      navigate: '导航',
      'route-change': '页面内跳转'
    };
    return {
      type: entry.type,
      label: labels[entry.type] || entry.type || '用户操作',
      target: String(targetText || '').slice(0, 80),
      url: entry.url || '',
      title: entry.title || '',
      at: entry.at || new Date().toISOString(),
      redacted: entry.redacted === true
    };
  }

  recordUserEvent(tab, payload = {}) {
    const entry = this.compactUserEvent({
      ...payload,
      tabId: tab.id,
      webContentsId: tab.webContents.id,
      url: payload.url || tab.webContents.getURL() || tab.url,
      title: payload.title || tab.webContents.getTitle() || tab.title,
      at: payload.at || new Date().toISOString()
    });
    this.userTakeoverEvents.push(entry);
    if (this.userTakeoverEvents.length > 80) {
      this.userTakeoverEvents = this.userTakeoverEvents.slice(-80);
    }
    this.emit('user-event', entry);
  }

  notifyTakeoverState(active, attention = null) {
    for (const tab of this.tabs.values()) {
      if (!tab.webContents.isDestroyed()) {
        tab.webContents.send('why-browser:user-takeover-state', { active, attention });
      }
    }
  }

  startUserTakeover(reason = 'user_requested', attention = null) {
    const tab = this.activeTab();
    this.userTakeoverActive = true;
    this.userTakeoverStartedAt = new Date().toISOString();
    this.userTakeoverAttention = attention;
    this.userTakeoverStartMeta = {
      reason,
      url: tab?.webContents.getURL() || tab?.url || '',
      title: tab?.webContents.getTitle() || tab?.title || '',
      tabId: tab?.id || null,
      webContentsId: tab?.webContents.id || null
    };
    this.userTakeoverEvents = [];
    this.notifyTakeoverState(true, attention);
    if (tab && !tab.webContents.isDestroyed()) tab.webContents.focus();
    return this.userTakeoverStatus();
  }

  finishUserTakeover() {
    const tab = this.activeTab();
    const completedAt = new Date().toISOString();
    const startedAt = this.userTakeoverStartedAt;
    const result = {
      active: false,
      startedAt,
      completedAt,
      durationMs: startedAt ? Date.now() - new Date(startedAt).getTime() : 0,
      start: this.userTakeoverStartMeta,
      final: {
        url: tab?.webContents.getURL() || tab?.url || '',
        title: tab?.webContents.getTitle() || tab?.title || '',
        tabId: tab?.id || null,
        webContentsId: tab?.webContents.id || null
      },
      eventCount: this.userTakeoverEvents.length,
      events: this.userTakeoverEvents.slice(-20)
    };
    this.userTakeoverActive = false;
    this.userTakeoverStartedAt = null;
    this.userTakeoverStartMeta = null;
    this.userTakeoverAttention = null;
    this.userTakeoverEvents = [];
    this.lastUserTakeoverResult = result;
    this.notifyTakeoverState(false, null);
    this.emitChange();
    return result;
  }

  userTakeoverStatus() {
    return {
      active: this.userTakeoverActive,
      startedAt: this.userTakeoverStartedAt,
      start: this.userTakeoverStartMeta,
      eventCount: this.userTakeoverEvents.length,
      latestEvent: this.userTakeoverEvents[this.userTakeoverEvents.length - 1] || null,
      recentEvents: this.userTakeoverEvents.slice(-10),
      lastResult: this.lastUserTakeoverResult
    };
  }

  emitChange() {
    this.emit('change', this.status());
  }

  setPageBounds(bounds) {
    this.pageBounds = bounds;
    for (const tab of this.tabs.values()) {
      tab.view.setBounds(bounds);
    }
  }

  activateTab(id) {
    if (!this.tabs.has(id)) return { success: false, error: 'Tab not found' };
    this.activeTabId = id;
    for (const tab of this.tabs.values()) {
      tab.view.setVisible(tab.id === id && !this.isStartBlank(tab));
      if (tab.id === id) {
        this.uiWindow.getWindow().contentView.addChildView(tab.view);
        this.uiWindow.bringOverlayToFront();
        tab.webContents.focus();
        if (this.userTakeoverActive) {
          tab.webContents.send('why-browser:user-takeover-state', { active: true, attention: this.userTakeoverAttention });
        }
      }
    }
    this.emitChange();
    return this.serializeTab(this.tabs.get(id));
  }

  isStartBlank(tab) {
    const url = tab?.url || tab?.webContents?.getURL?.() || 'about:blank';
    return url === 'about:blank';
  }

  updateActiveVisibility() {
    for (const tab of this.tabs.values()) {
      tab.view.setVisible(tab.id === this.activeTabId && !this.isStartBlank(tab));
    }
    this.uiWindow.bringOverlayToFront();
  }

  switchTabByIndex(index) {
    const tab = [...this.tabs.values()][Number(index)];
    if (!tab) return { success: false, error: `Tab index ${index} not found` };
    return this.activateTab(tab.id);
  }

  closeTab(index) {
    let tab;
    if (index === undefined || index === null || Number.isNaN(Number(index))) {
      tab = this.activeTab();
    } else {
      tab = [...this.tabs.values()][Number(index)];
    }
    if (!tab) return { success: false, error: 'Tab not found' };
    this.uiWindow.getWindow().contentView.removeChildView(tab.view);
    tab.webContents.close({ waitForBeforeUnload: false });
    this.tabs.delete(tab.id);
    if (this.activeTabId === tab.id) {
      this.activeTabId = this.tabs.keys().next().value || null;
    }
    if (!this.activeTabId) this.createTab('about:blank');
    else this.activateTab(this.activeTabId);
    this.emitChange();
    return { success: true };
  }

  closeAll() {
    for (const tab of this.tabs.values()) {
      try {
        this.uiWindow.getWindow().contentView.removeChildView(tab.view);
      } catch {
        // ignore close cleanup errors
      }
      if (!tab.webContents.isDestroyed()) {
        tab.webContents.close({ waitForBeforeUnload: false });
      }
    }
    this.tabs.clear();
    this.activeTabId = null;
    this.emitChange();
  }

  activeTab() {
    return this.activeTabId ? this.tabs.get(this.activeTabId) || null : null;
  }

  activeWebContents() {
    const tab = this.activeTab();
    if (!tab) throw new Error('Agent browser has no active tab yet');
    if (tab.webContents.isDestroyed()) throw new Error('Active tab is no longer available');
    return tab.webContents;
  }

  async navigate(url) {
    const normalized = normalizeUrl(url);
    const policy = this.policyManager.validateNavigation(normalized);
    if (!policy.allowed) return { success: false, error: policy.reason };
    const tab = this.activeTab();
    if (!tab) return { success: false, error: 'No active tab' };
    await tab.webContents.loadURL(normalized);
    tab.url = normalized;
    this.emitChange();
    return { success: true, url: normalized };
  }

  back() {
    const wc = this.activeWebContents();
    if (wc.canGoBack()) wc.goBack();
    return { success: true };
  }

  forward() {
    const wc = this.activeWebContents();
    if (wc.canGoForward()) wc.goForward();
    return { success: true };
  }

  reload() {
    this.activeWebContents().reload();
    return { success: true };
  }

  restartActiveTab() {
    const tab = this.activeTab();
    if (!tab) return { success: false, error: 'No active tab' };
    tab.crashed = false;
    tab.lastError = null;
    tab.webContents.reload();
    this.emitChange();
    return { success: true };
  }

  serializeTab(tab) {
    if (!tab) return null;
    const index = [...this.tabs.keys()].indexOf(tab.id);
    return {
      success: true,
      id: tab.webContents.id,
      tabId: tab.webContents.id,
      logicalTabId: tab.id,
      index,
      title: tab.title || tab.webContents.getTitle() || 'New tab',
      url: tab.url || tab.webContents.getURL() || 'about:blank',
      active: tab.id === this.activeTabId,
      loading: tab.loading,
      crashed: tab.crashed,
      lastError: tab.lastError
    };
  }

  listTabs() {
    return [...this.tabs.values()].map((tab) => this.serializeTab(tab));
  }

  status() {
    const active = this.activeTab();
    return {
      tabs: this.listTabs(),
      activeTab: active ? this.serializeTab(active) : null,
      activeWebContentsId: active ? active.webContents.id : null,
      userTakeover: this.userTakeoverStatus()
    };
  }
}

module.exports = { TabManager };
