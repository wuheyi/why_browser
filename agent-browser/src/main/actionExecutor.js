const pageScripts = require('../pageScripts');
const { normalizeUrl } = require('./config');

const REF_ATTR = 'data-da-ref';
const READ_ONLY_ACTIONS = new Set(['getTabs', 'getPageInfo', 'screenshot', 'snapshot']);
const ATTENTION_TYPES = new Set(['user_action_required', 'user_takeover']);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function shouldRetryRef(result) {
  return result?.success === false && (result.code === 'REF_STALE' || /Element not found/i.test(String(result.error || '')));
}

class ActionExecutor {
  constructor({ tabManager, uiWindow, cdpInput, traceRecorder }) {
    this.tabManager = tabManager;
    this.uiWindow = uiWindow;
    this.cdpInput = cdpInput;
    this.traceRecorder = traceRecorder;
    this.locked = false;
    this.paused = false;
    this.controlMode = 'user';
    this.currentAction = null;
    this.attention = null;
    this.userControl = {
      active: false,
      lastResult: null,
      latestEvent: null,
      eventCount: 0
    };
  }

  status() {
    return {
      locked: this.locked,
      paused: this.paused,
      controlMode: this.controlMode,
      currentAction: this.currentAction,
      attention: this.attention,
      userControl: this.userControl
    };
  }

  async setLocked(value, action = null, detail = null) {
    this.locked = value;
    this.currentAction = value ? action : null;
    await this.uiWindow.setLockedState({
      locked: this.locked,
      paused: this.paused,
      currentAction: this.currentAction,
      attention: this.attention,
      detail
    });
  }

  normalizeAttention(params = {}) {
    const type = ATTENTION_TYPES.has(String(params.type || '')) ? String(params.type) : 'user_action_required';
    const title = String(params.title || (type === 'user_takeover' ? '用户接管中' : '需要你处理')).trim();
    const message = String(params.message || '请在当前页面完成操作后点击继续。').trim();
    const detail = String(params.detail || '').trim();
    const platform = String(params.platform || '').trim();
    const url = String(params.url || '').trim();
    return {
      type,
      title,
      message,
      detail: detail || null,
      platform: platform || null,
      url: url || null,
      level: params.level === 'danger' ? 'danger' : 'warning',
      shortLabel: String(params.shortLabel || (type === 'user_takeover' ? '用户接管' : '需处理')).trim(),
      detectedAt: new Date().toISOString()
    };
  }

  async setAttention(attention) {
    this.attention = attention;
    this.uiWindow.updateRuntimeState({
      locked: this.locked,
      paused: this.paused,
      controlMode: this.controlMode,
      currentAction: this.currentAction,
      attention: this.attention,
      userControl: this.userControl
    });
  }

  async startUserTakeover(params = {}) {
    this.paused = true;
    this.controlMode = 'user';
    this.locked = false;
    this.currentAction = null;
    const attention = params.silent === true
      ? null
      : this.normalizeAttention({
          ...params,
          type: ATTENTION_TYPES.has(String(params.type || '')) ? String(params.type) : 'user_takeover',
          level: params.level || 'warning',
          shortLabel: params.shortLabel || '用户接管',
          title: params.title || '用户接管中',
          message: params.message || 'AI 已暂停，页面已交给用户操作。用户完成后点击“交还 AI”。'
        });
    const takeover = this.tabManager.startUserTakeover(params.reason || params.source || 'user_requested', attention);
    this.userControl = {
      ...takeover,
      active: true,
      lastResult: this.userControl.lastResult || null
    };
    this.attention = attention;
    await this.setLocked(false);
    this.traceRecorder.record({ type: 'takeover:start', userControl: this.userControl, attention: this.attention });
    return { success: true, paused: true, attention: this.attention, userControl: this.userControl };
  }

  async finishUserTakeover(params = {}) {
    const result = this.tabManager.finishUserTakeover();
    this.paused = params.keepPaused === true;
    this.controlMode = 'ai';
    this.locked = false;
    this.currentAction = null;
    this.attention = null;
    this.userControl = {
      active: false,
      lastResult: result,
      latestEvent: null,
      eventCount: result.eventCount || 0
    };
    await this.setLocked(!this.paused);
    this.traceRecorder.record({ type: 'takeover:end', result });
    return { success: true, paused: this.paused, userControl: this.userControl };
  }

  recordUserEvent(entry) {
    if (!this.userControl.active) return;
    this.userControl = {
      ...this.userControl,
      eventCount: Number(this.userControl.eventCount || 0) + 1,
      latestEvent: entry,
      recentEvents: this.tabManager.userTakeoverStatus().recentEvents
    };
    this.uiWindow.updateRuntimeState({
      locked: this.locked,
      paused: this.paused,
      controlMode: this.controlMode,
      currentAction: this.currentAction,
      attention: this.attention,
      userControl: this.userControl
    });
    this.traceRecorder.record({ type: 'user:event', event: entry });
  }

  runInPage(target, fn, ...args) {
    const argSource = JSON.stringify(args);
    const source = `
      (() => {
        const ${'REF_ATTR'} = ${JSON.stringify(REF_ATTR)};
        const resolveElement = ${pageScripts.resolveElement.toString()};
        const fn = ${fn.toString()};
        return fn(...${argSource});
      })()
    `;
    return target.executeJavaScript(source, true);
  }

  async waitForNavigationIdle(target, timeout = 12000) {
    if (!target || target.isDestroyed()) return;
    if (!target.isLoadingMainFrame()) return;
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, timeout);
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      target.once('did-stop-loading', done);
      target.once('did-finish-load', done);
      target.once('did-fail-load', done);
    });
  }

  async getTargetBox(params, { retry = true } = {}) {
    const target = this.tabManager.activeWebContents();
    await this.waitForNavigationIdle(target, 5000);
    let info = await this.runInPage(target, pageScripts.getTargetBox, params);
    if (retry && shouldRetryRef(info) && params?.ref) {
      await this.runInPage(target, pageScripts.getSnapshot, {
        interactive: true,
        compact: true,
        depth: 7,
        maxRefs: 120,
        maxChars: 16000,
        inView: false
      }).catch(() => null);
      info = await this.runInPage(target, pageScripts.getTargetBox, params);
      if (info && typeof info === 'object') {
        info.refRetried = true;
      }
    }
    return info;
  }

  async runClick(params, clickCount = 1) {
    const target = this.tabManager.activeWebContents();
    const targetInfo = await this.getTargetBox(params);
    if (!targetInfo?.success) return targetInfo;
    const beforeTabCount = this.tabManager.listTabs().length;
    const beforeActiveTabId = this.tabManager.activeTab()?.id || null;
    const beforeUrl = target.getURL();
    const beforeTitle = target.getTitle();
    await this.cdpInput.clickAt(target, targetInfo.x, targetInfo.y, clickCount, (x, y, down) => this.uiWindow.moveCursor(x, y, down));
    await sleep(80);
    const afterUrl = target.getURL();
    const afterTitle = target.getTitle();
    const afterTabCount = this.tabManager.listTabs().length;
    const afterActiveTabId = this.tabManager.activeTab()?.id || null;
    const openedOrSwitchedTab = beforeTabCount !== afterTabCount || beforeActiveTabId !== afterActiveTabId;
    let fallback = false;
    if (clickCount === 1 && !openedOrSwitchedTab && beforeUrl === afterUrl && beforeTitle === afterTitle) {
      const domResult = await this.runInPage(target, pageScripts.activateElement, params).catch((error) => ({
        success: false,
        error: error instanceof Error ? error.message : String(error)
      }));
      fallback = domResult?.success === true;
    }
    return {
      success: true,
      tag: targetInfo.tag,
      text: targetInfo.text,
      method: clickCount > 1 ? 'agent-cdp-dblclick' : (fallback ? 'agent-cdp-click+dom-fallback' : 'agent-cdp-click'),
      fallback
    };
  }

  async runFill(params, append = false) {
    const target = this.tabManager.activeWebContents();
    const info = await this.getTargetBox(params);
    if (!info?.success) return info;
    await this.cdpInput.clickAt(target, info.x, info.y, 1, (x, y, down) => this.uiWindow.moveCursor(x, y, down));

    if (!append) {
      await this.cdpInput.press(target, process.platform === 'darwin' ? 'Meta+a' : 'Control+a', 'press');
      await this.cdpInput.press(target, 'Backspace', 'press');
    }

    const text = String(params?.text ?? '');
    if (text) {
      await this.cdpInput.insertText(target, text);
    }
    await sleep(40);

    const value = await this.runInPage(target, pageScripts.getElementData, { ...params, mode: 'value' }).catch(() => null);
    if (value?.success === true) {
      return { success: true, method: 'agent-cdp-insert-text', tag: info.tag, value: value.value };
    }

    return await this.runInPage(target, pageScripts.fillElement, { ...params, append });
  }

  async runPress(params, phase) {
    const target = this.tabManager.activeWebContents();
    return await this.cdpInput.press(target, params?.key, phase);
  }

  async captureScreenshot(params) {
    const target = this.tabManager.activeWebContents();
    const fullPage = params?.fullPage === true;
    if (!fullPage) {
      const image = await target.capturePage();
      return {
        success: true,
        dataUrl: image.toDataURL(),
        format: 'png',
        method: 'agent-capture-page',
        fullPage: false
      };
    }

    return await this.cdpInput.withDebugger(target, async (dbg) => {
      await dbg.sendCommand('Page.enable').catch(() => {});
      const metrics = await dbg.sendCommand('Page.getLayoutMetrics');
      const content = metrics.cssContentSize || metrics.contentSize || {};
      const width = Math.max(1, Math.ceil(content.width || 1));
      const height = Math.max(1, Math.ceil(content.height || 1));
      const scale = Math.max(1, Number(params?.scale) || 1);
      const result = await dbg.sendCommand('Page.captureScreenshot', {
        format: 'png',
        fromSurface: true,
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width, height, scale }
      });
      return {
        success: true,
        dataUrl: `data:image/png;base64,${result.data}`,
        format: 'png',
        method: 'agent-cdp-fullpage',
        fullPage: true,
        contentSize: { width, height },
        scale
      };
    });
  }

  async execute(action, params = {}, queueItem = null) {
    if (action === 'ping') return { success: true, message: 'pong' };
    if (action === 'agentPause') {
      this.paused = true;
      await this.setLocked(false);
      if (params && Object.keys(params).length > 0) {
        await this.setAttention(this.normalizeAttention(params));
      }
      return { success: true, paused: true };
    }
    if (action === 'agentResume') {
      if (this.userControl.active) {
        return await this.finishUserTakeover({ source: 'resume' });
      }
      this.paused = false;
      this.controlMode = 'ai';
      this.attention = null;
      await this.setLocked(true);
      return { success: true, paused: false };
    }
    if (action === 'agentTakeover') {
      return await this.startUserTakeover(params);
    }
    if (action === 'agentHandoff') {
      return await this.finishUserTakeover(params);
    }
    if (action === 'agentAttention') {
      this.paused = true;
      this.controlMode = 'user';
      await this.setLocked(false);
      const attention = this.normalizeAttention(params);
      await this.setAttention(attention);
      this.traceRecorder.record({ type: 'attention:required', attention });
      return { success: true, paused: true, attention };
    }
    if (action === 'agentClearAttention') {
      this.attention = null;
      await this.setLocked(false);
      return { success: true, attention: null };
    }
    if (this.userControl.active) {
      await this.finishUserTakeover({ source: 'ai-command' });
    }
    if (this.paused) return { success: false, error: 'Agent browser is paused' };

    const startedAt = Date.now();
    const lockAction = !READ_ONLY_ACTIONS.has(action);
    if (lockAction) await this.setLocked(true, action, { target: params?.ref || params?.selector || null });
    this.traceRecorder.record({ type: 'action:start', action, params, queueId: queueItem?.id || null });

    try {
      const target = () => this.tabManager.activeWebContents();
      let result;
      switch (action) {
        case 'snapshot':
          result = await this.runInPage(target(), pageScripts.getSnapshot, params);
          break;
        case 'click':
          result = await this.runClick(params, 1);
          break;
        case 'dblclick':
          result = await this.runClick(params, 2);
          break;
        case 'hover': {
          const info = await this.getTargetBox(params);
          if (!info?.success) {
            result = info;
            break;
          }
          await this.uiWindow.moveCursor(info.x, info.y, false);
          await this.cdpInput.sendMouse(target(), 'mouseMoved', { x: info.x, y: info.y, button: 'none', buttons: 0 });
          result = { success: true, tag: info.tag, text: info.text, method: 'agent-cdp-hover' };
          break;
        }
        case 'drag': {
          const source = await this.getTargetBox({ ref: params.sourceRef, selector: params.sourceSelector });
          if (!source?.success) {
            result = source;
            break;
          }
          const dest = await this.getTargetBox({ ref: params.targetRef, selector: params.targetSelector });
          if (!dest?.success) {
            result = dest;
            break;
          }
          await this.uiWindow.moveCursor(source.x, source.y, true);
          await this.cdpInput.sendMouse(target(), 'mousePressed', { x: source.x, y: source.y, button: 'left', buttons: 1, clickCount: 1 });
          await this.cdpInput.sendMouse(target(), 'mouseMoved', { x: dest.x, y: dest.y, button: 'left', buttons: 1 });
          await this.uiWindow.moveCursor(dest.x, dest.y, true);
          await this.cdpInput.sendMouse(target(), 'mouseReleased', { x: dest.x, y: dest.y, button: 'left', buttons: 0, clickCount: 1 });
          await this.uiWindow.moveCursor(dest.x, dest.y, false);
          result = { success: true, method: 'agent-cdp-drag' };
          break;
        }
        case 'fill':
          result = await this.runFill(params, false);
          break;
        case 'type':
        case 'inputText':
          result = await this.runFill(params, params.clear === true ? false : true);
          break;
        case 'focus':
          result = await this.runInPage(target(), pageScripts.focusElement, params);
          break;
        case 'select':
          result = await this.runInPage(target(), pageScripts.selectOption, params);
          break;
        case 'check':
          result = await this.runInPage(target(), pageScripts.setChecked, params, true);
          break;
        case 'uncheck':
          result = await this.runInPage(target(), pageScripts.setChecked, params, false);
          break;
        case 'press':
          result = await this.runPress(params, 'press');
          break;
        case 'keydown':
          result = await this.runPress(params, 'keydown');
          break;
        case 'keyup':
          result = await this.runPress(params, 'keyup');
          break;
        case 'scroll':
          result = await this.runInPage(target(), pageScripts.scrollPage, params);
          break;
        case 'scrollIntoView':
          result = await this.runInPage(target(), pageScripts.scrollIntoView, params);
          break;
        case 'wait':
          if (params.ms !== undefined) {
            const waited = Math.max(0, Number(params.ms) || 0);
            await sleep(waited);
            result = { success: true, waited };
          } else {
            result = await this.runInPage(target(), pageScripts.waitFor, params);
          }
          break;
        case 'navigate':
          result = await this.tabManager.navigate(normalizeUrl(params.url));
          break;
        case 'back':
          result = this.tabManager.back();
          break;
        case 'forward':
          result = this.tabManager.forward();
          break;
        case 'reload':
          result = this.tabManager.reload();
          break;
        case 'newTab':
          result = this.tabManager.createTab(normalizeUrl(params.url || 'about:blank'));
          break;
        case 'switchTab':
          result = this.tabManager.switchTabByIndex(params.index);
          break;
        case 'closeTab':
          result = this.tabManager.closeTab(params.index);
          break;
        case 'getTabs':
          result = { success: true, tabs: this.tabManager.listTabs() };
          break;
        case 'getPageInfo': {
          const wc = target();
          const info = { title: wc.getTitle(), url: wc.getURL() };
          if (params.type === 'title') result = { success: true, title: info.title };
          else if (params.type === 'url') result = { success: true, url: info.url };
          else result = { success: true, ...info };
          break;
        }
        case 'getText':
          result = await this.runInPage(target(), pageScripts.getElementData, { ...params, mode: 'text' });
          break;
        case 'getValue':
          result = await this.runInPage(target(), pageScripts.getElementData, { ...params, mode: 'value' });
          break;
        case 'getHtml':
          result = await this.runInPage(target(), pageScripts.getElementData, { ...params, mode: 'html' });
          break;
        case 'getAttr':
          result = await this.runInPage(target(), pageScripts.getElementData, { ...params, mode: 'attr' });
          break;
        case 'getCount':
          result = await this.runInPage(target(), pageScripts.getElementData, { ...params, mode: 'count' });
          break;
        case 'getBox':
          result = await this.runInPage(target(), pageScripts.getElementData, { ...params, mode: 'box' });
          break;
        case 'isVisible':
          result = await this.runInPage(target(), pageScripts.getElementData, { ...params, mode: 'visible' });
          break;
        case 'screenshot':
          result = await this.captureScreenshot(params);
          break;
        case 'eval':
          result = { success: false, error: 'eval is disabled in agent-browser backend' };
          break;
        case 'downloadImage':
        case 'upload':
        case 'pdf':
        case 'shadowInput':
          result = { success: false, error: `${action} is not supported in agent-browser V2` };
          break;
        default:
          result = { success: false, error: `Unknown action: ${action}` };
      }

      this.traceRecorder.record({
        type: 'action:end',
        action,
        ok: result?.success !== false,
        durationMs: Date.now() - startedAt,
        resultSummary: this.summarizeResult(result)
      });
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.traceRecorder.record({ type: 'action:error', action, error: message, durationMs: Date.now() - startedAt });
      return { success: false, error: message };
    } finally {
      if (lockAction) await this.setLocked(this.controlMode === 'ai' && !this.paused);
    }
  }

  summarizeResult(result) {
    if (!result || typeof result !== 'object') return result;
    const summary = { ...result };
    if (typeof summary.snapshot === 'string') summary.snapshot = `[${summary.snapshot.length} chars]`;
    if (typeof summary.html === 'string') summary.html = `[${summary.html.length} chars]`;
    if (typeof summary.dataUrl === 'string') summary.dataUrl = `[${summary.dataUrl.length} chars]`;
    return summary;
  }
}

module.exports = { ActionExecutor };
