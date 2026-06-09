const { BrowserWindow, WebContentsView, clipboard, ipcMain } = require('electron');
const { EventEmitter } = require('node:events');
const path = require('node:path');

class UIWindow extends EventEmitter {
  constructor({ config, paths, bundledSkill }) {
    super();
    this.config = config;
    this.paths = paths;
    this.bundledSkill = bundledSkill || null;
    this.window = null;
    this.overlayView = null;
    this.pageBounds = { x: 0, y: 82, width: 1000, height: 700 };
    this.overlayHideTimer = null;
    this.latestState = null;
  }

  async create() {
    this.window = new BrowserWindow({
      width: 1240,
      height: 860,
      minWidth: 760,
      minHeight: 520,
      title: 'Why Browser',
      backgroundColor: '#f5f5f1',
      titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
      trafficLightPosition: process.platform === 'darwin' ? { x: 13, y: 16 } : undefined,
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload.js'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: false
      }
    });

    this.window.on('closed', () => {
      this.window = null;
    });

    this.bindIpc();
    await this.window.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
    await this.createOverlay();
  }

  async createOverlay() {
    if (!this.window) return;
    this.overlayView = new WebContentsView({
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true
      }
    });
    this.overlayView.setBackgroundColor('#00000000');
    this.overlayView.setBounds(this.pageBounds);
    this.overlayView.setVisible(false);
    this.window.contentView.addChildView(this.overlayView);
    await this.overlayView.webContents.loadFile(path.join(__dirname, '..', 'overlay', 'index.html'));
  }

  bindIpc() {
    ipcMain.handle('agent:get-config', () => ({
      profile: this.config.profile,
      profilePath: this.paths.profileRoot,
      ephemeral: this.config.ephemeral,
      initialUrl: this.config.url,
      controlPort: this.config.controlPort,
      skill: this.bundledSkill
    }));

    ipcMain.handle('agent:copy-text', (_event, text) => {
      clipboard.writeText(String(text || ''));
      return { success: true };
    });

    ipcMain.on('agent:layout', (_event, payload) => {
      const rect = payload?.pageRect || {};
      const bounds = {
        x: Math.max(0, Math.round(Number(rect.x) || 0)),
        y: Math.max(0, Math.round(Number(rect.y) || 0)),
        width: Math.max(1, Math.round(Number(rect.width) || 1)),
        height: Math.max(1, Math.round(Number(rect.height) || 1))
      };
      this.pageBounds = bounds;
      this.overlayView?.setBounds(bounds);
      this.emit('layout', bounds);
    });

    ipcMain.on('agent:ui-command', (_event, payload) => {
      this.emit('ui-command', payload?.type, payload?.payload || {});
    });
  }

  getWindow() {
    if (!this.window || this.window.isDestroyed()) {
      throw new Error('Agent browser window is not available');
    }
    return this.window;
  }

  sendState(state) {
    this.latestState = state;
    if (this.window && !this.window.isDestroyed()) {
      this.window.webContents.send('agent:ui-state', state);
    }
  }

  updateRuntimeState(partial = {}) {
    this.sendState({
      ...(this.latestState || {}),
      runtime: {
        ...((this.latestState || {}).runtime || {}),
        ...partial
      }
    });
  }

  bringOverlayToFront() {
    if (!this.window || !this.overlayView) return;
    this.window.contentView.addChildView(this.overlayView);
  }

  async setOverlayState({ visible, locked, cursor, ripple, drag }) {
    if (!this.overlayView || this.overlayView.webContents.isDestroyed()) return;
    if (visible) {
      clearTimeout(this.overlayHideTimer);
      this.overlayView.setVisible(true);
      this.bringOverlayToFront();
    }
    const payload = JSON.stringify({ locked, cursor, ripple, drag });
    await this.overlayView.webContents.executeJavaScript(`window.agentOverlay && window.agentOverlay.update(${payload})`, true).catch(() => {});
    if (!visible) {
      clearTimeout(this.overlayHideTimer);
      this.overlayHideTimer = setTimeout(() => {
        if (this.overlayView && !this.overlayView.webContents.isDestroyed()) {
          this.overlayView.setVisible(false);
        }
      }, 650);
    }
  }

  async setLockedState({ locked, currentAction, paused, attention }) {
    this.updateRuntimeState({
      locked,
      paused,
      currentAction,
      attention
    });
    await this.setOverlayState({ visible: locked, locked });
  }

  async moveCursor(x, y, down = false) {
    await this.setOverlayState({
      visible: true,
      locked: true,
      cursor: { x, y, down },
      ripple: down ? { x, y } : null
    });
  }
}

module.exports = { UIWindow };
