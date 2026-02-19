/**
 * DeepAgents Browser Control - Background Service Worker
 * 
 * 通过 WebSocket 与 Python 服务器通信，实现 DOM 操作。
 * 参考 agent-browser (https://github.com/vercel-labs/agent-browser) 设计。
 * 
 * 核心功能：
 * - snapshot: 返回带 refs 的可访问性树（AI 最佳实践）
 * - 完整的浏览器自动化命令集
 */

// 元素索引属性（用于 ref 定位）
const CLICK_ID_ATTR = 'data-deepagents_click_id';
// Ref 前缀（参考 agent-browser 的 @e1, @e2 格式）
const REF_PREFIX = 'e';

// WebSocket 配置
const WS_URL = 'ws://127.0.0.1:19222';
const RECONNECT_INTERVAL = 3000;

// WebSocket 连接
let ws = null;
let reconnectTimer = null;

/**
 * 连接到 WebSocket 服务器
 */
function connectWebSocket() {
  if (ws && ws.readyState === WebSocket.OPEN) {
    return;
  }
  
  try {
    ws = new WebSocket(WS_URL);
    
    ws.onopen = () => {
      console.log('[DeepAgents] 已连接到服务器');
      if (reconnectTimer) {
        clearInterval(reconnectTimer);
        reconnectTimer = null;
      }
    };
    
    ws.onmessage = async (event) => {
      try {
        const message = JSON.parse(event.data);
        console.log('[DeepAgents] 收到命令:', message.action);
        await handleMessage(message);
      } catch (error) {
        console.error('[DeepAgents] 处理消息失败:', error);
      }
    };
    
    ws.onclose = () => {
      console.log('[DeepAgents] 连接已断开，将在 3 秒后重连...');
      ws = null;
      scheduleReconnect();
    };
    
    ws.onerror = (error) => {
      console.error('[DeepAgents] WebSocket 错误:', error);
    };
    
  } catch (error) {
    console.error('[DeepAgents] 连接失败:', error);
    scheduleReconnect();
  }
}

/**
 * 安排重连
 */
function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setInterval(() => {
    console.log('[DeepAgents] 尝试重连...');
    connectWebSocket();
  }, RECONNECT_INTERVAL);
}

/**
 * 发送响应到服务器
 */
function sendResponse(id, result) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ id, result }));
  }
}

/**
 * 处理来自服务器的消息
 */
function normalizePotentialRef(value) {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (/^@e\d+$/i.test(trimmed)) return trimmed.slice(1).toLowerCase();
  if (/^ref=e\d+$/i.test(trimmed)) return trimmed.slice(4).toLowerCase();
  if (/^e\d+$/i.test(trimmed)) return trimmed.toLowerCase();
  return value;
}

function normalizeMessageParams(rawParams) {
  if (!rawParams || typeof rawParams !== 'object') return {};
  const normalized = {};
  for (const [key, value] of Object.entries(rawParams)) {
    if (typeof value === 'string' && /(ref|source|target)/i.test(key)) {
      normalized[key] = normalizePotentialRef(value);
    } else {
      normalized[key] = value;
    }
  }
  return normalized;
}

async function handleMessage(message) {
  const { id, action, params } = message;
  const normalizedParams = normalizeMessageParams(params);
  let result;
  
  try {
    switch (action) {
      // ==================== Core Commands ====================
      case 'getElements':
        result = await getInteractiveElements(normalizedParams);
        break;
      case 'snapshot':
        result = await getSnapshot(normalizedParams);
        break;
      case 'click':
        result = await clickElement(normalizedParams);
        break;
      case 'dblclick':
        result = await dblclickElement(normalizedParams);
        break;
      case 'fill':
        result = await fillElement(normalizedParams);
        break;
      case 'type':
        result = await typeElement(normalizedParams);
        break;
      case 'inputText':
        result = await inputTextAdvanced(normalizedParams);
        break;
      case 'shadowInput':
        result = await shadowDOMInput(normalizedParams);
        break;
      case 'focus':
        result = await focusElement(normalizedParams);
        break;
      case 'hover':
        result = await hoverElement(normalizedParams);
        break;
      case 'select':
        result = await selectOption(normalizedParams);
        break;
      case 'check':
        result = await checkElement(normalizedParams);
        break;
      case 'uncheck':
        result = await uncheckElement(normalizedParams);
        break;
      case 'press':
        result = await pressKey(normalizedParams);
        break;
      case 'keydown':
        result = await keyDown(normalizedParams);
        break;
      case 'keyup':
        result = await keyUp(normalizedParams);
        break;
      case 'scrollIntoView':
        result = await scrollIntoView(normalizedParams);
        break;
      case 'drag':
        result = await dragElement(normalizedParams);
        break;
      case 'screenshot':
        result = await takeScreenshot(normalizedParams);
        break;
      case 'upload':
        result = await uploadFiles(normalizedParams);
        break;
      case 'pdf':
        result = await savePdf(normalizedParams);
        break;
        
      // ==================== Get Info ====================
      case 'getText':
        result = await getElementText(normalizedParams);
        break;
      case 'getHtml':
        result = await getElementHtml(normalizedParams);
        break;
      case 'getValue':
        result = await getElementValue(normalizedParams);
        break;
      case 'getAttr':
        result = await getElementAttr(normalizedParams);
        break;
      case 'getCount':
        result = await getElementCount(normalizedParams);
        break;
      case 'getBox':
        result = await getElementBox(normalizedParams);
        break;
        
      // ==================== Check State ====================
      case 'isVisible':
        result = await isElementVisible(normalizedParams);
        break;
      case 'isEnabled':
        result = await isElementEnabled(normalizedParams);
        break;
      case 'isChecked':
        result = await isElementChecked(normalizedParams);
        break;
      
      // ==================== Eval JavaScript ====================
      case 'eval':
        result = await evalScript(normalizedParams);
        break;
      
      // ==================== Download ====================
      case 'downloadImage':
        result = await downloadImageFromPage(normalizedParams);
        break;
        
      // ==================== Wait ====================
      case 'wait':
        result = await waitFor(normalizedParams);
        break;
        
      // ==================== Tabs & Navigation ====================
      case 'navigate':
        result = await navigateTo(normalizedParams);
        break;
      case 'back':
        result = await goBack();
        break;
      case 'forward':
        result = await goForward();
        break;
      case 'reload':
        result = await reloadPage();
        break;
      case 'getTabs':
        result = await getTabs();
        break;
      case 'switchTab':
        result = await switchTab(normalizedParams);
        break;
      case 'newTab':
        result = await newTab(normalizedParams);
        break;
      case 'closeTab':
        result = await closeTab(normalizedParams);
        break;
      case 'getPageInfo':
        result = await getPageInfo(normalizedParams);
        break;
        
      // ==================== Other ====================
      case 'scroll':
        result = await scrollPage(normalizedParams);
        break;
      case 'highlight':
        result = await highlightElement(normalizedParams);
        break;
      case 'ping':
        result = { success: true, message: 'pong' };
        break;
      default:
        result = { success: false, error: `Unknown action: ${action}` };
    }
  } catch (error) {
    result = { success: false, error: error.message };
  }
  
  // 发送响应
  sendResponse(id, result);
}

/**
 * 获取当前标签页的可交互元素（参考 InfiniSynapse 设计）
 */
async function getInteractiveElements(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab?.id) {
    return { success: false, error: 'No active tab found' };
  }
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (selector, clickIdAttr) => {
        // 清除旧的索引
        document.querySelectorAll(`[${clickIdAttr}]`).forEach(el => {
          el.removeAttribute(clickIdAttr);
        });
        
        const defaultSelector = 'button, a, input, textarea, select, [onclick], [role="button"], [role="link"], [tabindex]:not([tabindex="-1"])';
        const elements = document.querySelectorAll(selector || defaultSelector);
        
        let index = 0;
        const result = [];
        
        for (const el of elements) {
          const rect = el.getBoundingClientRect();
          const visible = rect.width > 0 && rect.height > 0 && 
                         rect.top < window.innerHeight && rect.bottom > 0 &&
                         rect.left < window.innerWidth && rect.right > 0;
          
          if (!visible) continue;
          
          // 检查是否被遮挡
          const centerX = rect.left + rect.width / 2;
          const centerY = rect.top + rect.height / 2;
          const topElement = document.elementFromPoint(centerX, centerY);
          const isAccessible = topElement === el || el.contains(topElement) || topElement?.contains(el);
          
          if (!isAccessible) continue;
          
          // 给可见元素添加索引属性（InfiniSynapse 风格）
          el.setAttribute(clickIdAttr, index);
          
          result.push({
            index: index++,
            tag: el.tagName.toLowerCase(),
            type: el.type || null,
            id: el.id || null,
            className: typeof el.className === 'string' ? el.className.slice(0, 100) : '',
            text: (el.innerText || el.value || el.placeholder || el.getAttribute('aria-label') || '').slice(0, 100).trim(),
            name: el.name || null,
            href: el.href || null,
            rect: { 
              x: Math.round(rect.x), 
              y: Math.round(rect.y), 
              width: Math.round(rect.width), 
              height: Math.round(rect.height) 
            }
          });
        }
        
        return result;
      },
      args: [params.selector || null, CLICK_ID_ATTR]
    });
    
    return { success: true, elements: results[0]?.result || [] };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 解析点击目标并返回中心坐标（用于可信点击）
 */
async function resolveClickTarget(tabId, params) {
  const ref = params.ref || '';
  const index = params.index ?? -1;
  const selector = params.selector || '';
  const x = params.x ?? -1;
  const y = params.y ?? -1;

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: (refId, idx, sel, coordX, coordY, clickIdAttr) => {
        function querySelectorDeep(root, query) {
          if (!query) return null;
          let found = null;
          try {
            found = root.querySelector(query);
          } catch {
            return null;
          }
          if (found) return found;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              found = querySelectorDeep(el.shadowRoot, query);
              if (found) return found;
            }
          }
          return null;
        }

        function findByRef(root, targetRef) {
          if (!targetRef) return null;
          const direct = root.querySelector(`[data-da-ref="${targetRef}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByRef(el.shadowRoot, targetRef);
              if (found) return found;
            }
          }
          return null;
        }

        function findByIndex(root, targetIndex) {
          if (targetIndex < 0) return null;
          const direct = root.querySelector(`[${clickIdAttr}="${targetIndex}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByIndex(el.shadowRoot, targetIndex);
              if (found) return found;
            }
          }
          return null;
        }

        function resolveTarget() {
          if (refId && refId.length > 0) {
            const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
            return findByRef(document, normalizedRef);
          }
          if (sel && sel.length > 0) {
            return querySelectorDeep(document, sel);
          }
          if (idx >= 0) {
            return findByIndex(document, idx);
          }
          if (coordX >= 0 && coordY >= 0) {
            return document.elementFromPoint(coordX, coordY);
          }
          return null;
        }

        const element = resolveTarget();
        if (!element || !(element instanceof HTMLElement)) {
          return { success: false, error: 'Element not found' };
        }

        element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'auto' });
        try {
          element.focus({ preventScroll: true });
        } catch {
          element.focus();
        }

        const rect = element.getBoundingClientRect();
        if (!rect || (rect.width === 0 && rect.height === 0)) {
          return { success: false, error: 'Element has no visible bounding box' };
        }

        return {
          success: true,
          x: Math.round(rect.left + rect.width / 2),
          y: Math.round(rect.top + rect.height / 2),
          tag: element.tagName.toLowerCase(),
          text: (element.innerText || element.value || '').slice(0, 50)
        };
      },
      args: [ref, index, selector, x, y, CLICK_ID_ATTR]
    });

    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 使用 Chrome DevTools 协议发送可信鼠标点击
 */
async function performTrustedClick(tabId, x, y) {
  const target = { tabId };
  const protocolVersion = '1.3';

  try {
    await chrome.debugger.attach(target, protocolVersion);
  } catch (error) {
    return { success: false, error: `Attach debugger failed: ${error.message}` };
  }

  try {
    await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y,
      button: 'none',
      buttons: 0
    });
    await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      buttons: 1,
      clickCount: 1
    });
    await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button: 'left',
      buttons: 0,
      clickCount: 1
    });

    return { success: true };
  } catch (error) {
    return { success: false, error: `Trusted click failed: ${error.message}` };
  } finally {
    try {
      await chrome.debugger.detach(target);
    } catch {
      // 忽略 detach 异常，避免覆盖业务结果
    }
  }
}

/**
 * 使用 Chrome DevTools 协议按指定 tab 截图（避免依赖当前可见页切换）
 */
async function captureTabScreenshotWithDebugger(tabId, options = {}) {
  if (!chrome.debugger) {
    return { success: false, error: 'Chrome debugger API unavailable' };
  }

  const fullPage = options.fullPage === true;
  const requestedScaleValue = Number(options.scale);
  const requestedScale =
    Number.isFinite(requestedScaleValue) && requestedScaleValue > 0 ? requestedScaleValue : null;
  const target = { tabId };
  const protocolVersion = '1.3';

  try {
    await chrome.debugger.attach(target, protocolVersion);
  } catch (error) {
    return { success: false, error: `Attach debugger failed: ${error.message}` };
  }

  try {
    // 部分页面在未启用 Page 域时会拒绝截图，忽略 enable 失败并继续尝试截图。
    try {
      await chrome.debugger.sendCommand(target, 'Page.enable');
    } catch {
      // no-op
    }

    const metrics = await chrome.debugger.sendCommand(target, 'Page.getLayoutMetrics');
    const cssContentSize = metrics?.cssContentSize || metrics?.contentSize || {};
    const cssVisualViewport = metrics?.cssVisualViewport || metrics?.visualViewport || {};
    const cssLayoutViewport = metrics?.cssLayoutViewport || metrics?.layoutViewport || {};

    const contentWidth = Math.max(1, Math.ceil(cssContentSize.width || 0));
    const contentHeight = Math.max(1, Math.ceil(cssContentSize.height || 0));
    const viewportWidth = Math.max(1, Math.ceil(cssVisualViewport.clientWidth || cssLayoutViewport.clientWidth || 0));
    const viewportHeight = Math.max(1, Math.ceil(cssVisualViewport.clientHeight || cssLayoutViewport.clientHeight || 0));
    const viewportX = Math.max(0, Number(cssVisualViewport.pageX || 0));
    const viewportY = Math.max(0, Number(cssVisualViewport.pageY || 0));

    let devicePixelRatio = 1;
    try {
      const dprResult = await chrome.debugger.sendCommand(target, 'Runtime.evaluate', {
        expression: 'window.devicePixelRatio || 1',
        returnByValue: true
      });
      const dprValue = Number(dprResult?.result?.value);
      if (Number.isFinite(dprValue) && dprValue > 0) {
        devicePixelRatio = dprValue;
      }
    } catch {
      // Ignore Runtime.evaluate failures and fallback to 1x scale.
    }

    const clipWidth = fullPage ? contentWidth : viewportWidth;
    const clipHeight = fullPage ? contentHeight : viewportHeight;
    const clipX = fullPage ? 0 : viewportX;
    const clipY = fullPage ? 0 : viewportY;

    // Keep screenshot crisp on HiDPI displays while preventing oversized captures.
    const MAX_CAPTURE_DIMENSION = 16384;
    const MAX_SCALE = 3;
    const maxScaleByWidth = MAX_CAPTURE_DIMENSION / Math.max(1, clipWidth);
    const maxScaleByHeight = MAX_CAPTURE_DIMENSION / Math.max(1, clipHeight);
    const defaultScale = Math.max(devicePixelRatio, 2);
    const desiredScale = requestedScale || defaultScale;
    const clipScale = Math.max(1, Math.min(desiredScale, MAX_SCALE, maxScaleByWidth, maxScaleByHeight));
    const scale = Math.round(clipScale * 100) / 100;

    let captureOptions = {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: fullPage,
      clip: {
        x: clipX,
        y: clipY,
        width: clipWidth,
        height: clipHeight,
        scale
      }
    };
    let contentSize = null;
    if (fullPage) {
      contentSize = { width: contentWidth, height: contentHeight };
    }

    const result = await chrome.debugger.sendCommand(target, 'Page.captureScreenshot', captureOptions);

    const base64 = result && typeof result.data === 'string' ? result.data : '';
    if (!base64) {
      return { success: false, error: 'Page.captureScreenshot returned empty data' };
    }

    return {
      success: true,
      dataUrl: `data:image/png;base64,${base64}`,
      format: 'png',
      method: fullPage ? 'debugger-fullpage' : 'debugger',
      fullPage,
      contentSize,
      scale,
      requestedScale: requestedScale || undefined,
      devicePixelRatio
    };
  } catch (error) {
    return { success: false, error: `Debugger screenshot failed: ${error.message}` };
  } finally {
    try {
      await chrome.debugger.detach(target);
    } catch {
      // Ignore detach errors to avoid masking screenshot result.
    }
  }
}

/**
 * 点击元素（参考 InfiniSynapse 的三种定位策略 + 视觉反馈）
 */
async function clickElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab?.id) {
    return { success: false, error: 'No active tab found' };
  }
  
  // 处理参数，确保可序列化（null -> -1 或 ''）
  const ref = params.ref || '';  // ref 参数（如 "e0", "e1"）
  const index = params.index ?? -1;
  const selector = params.selector || '';
  const x = params.x ?? -1;
  const y = params.y ?? -1;
  const showEffect = params.showEffect !== false;

  // 优先尝试可信点击（可触发更多站点的真实交互）
  const targetInfo = await resolveClickTarget(tab.id, { ref, index, selector, x, y });
  if (targetInfo.success && chrome.debugger) {
    const trustedResult = await performTrustedClick(tab.id, targetInfo.x, targetInfo.y);
    if (trustedResult.success) {
      return {
        success: true,
        tag: targetInfo.tag,
        text: targetInfo.text,
        method: 'trusted'
      };
    }
  }
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, idx, sel, coordX, coordY, clickIdAttr, showClickEffect) => {
        function querySelectorDeep(root, selector) {
          if (!selector) return null;
          let found = null;
          try {
            found = root.querySelector(selector);
          } catch {
            return null;
          }
          if (found) return found;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              found = querySelectorDeep(el.shadowRoot, selector);
              if (found) return found;
            }
          }
          return null;
        }

        function findByRef(root, targetRef) {
          if (!targetRef) return null;
          const direct = root.querySelector(`[data-da-ref="${targetRef}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByRef(el.shadowRoot, targetRef);
              if (found) return found;
            }
          }
          return null;
        }

        function findByIndex(root, targetIndex) {
          if (targetIndex < 0) return null;
          const direct = root.querySelector(`[${clickIdAttr}="${targetIndex}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByIndex(el.shadowRoot, targetIndex);
              if (found) return found;
            }
          }
          return null;
        }

        // 四种定位策略（按优先级）
        function resolveTarget() {
          // 1. byRef: 通过 data-da-ref 属性（推荐）
          if (refId && refId.length > 0) {
            const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
            return findByRef(document, normalizedRef);
          }
          // 2. bySelector: 通过 CSS 选择器
          if (sel && sel.length > 0) {
            return querySelectorDeep(document, sel);
          }
          // 3. byIndex: 通过 get_elements 返回的索引
          if (idx >= 0) {
            return findByIndex(document, idx);
          }
          // 4. byCoordinates: 通过坐标
          if (coordX >= 0 && coordY >= 0) {
            return document.elementFromPoint(coordX, coordY);
          }
          return null;
        }
        
        // 点击效果动画（参考 InfiniSynapse 的 manus-action-click-effect）
        function showRippleEffect(element) {
          if (!showClickEffect) return;
          const rect = element.getBoundingClientRect();
          const ripple = document.createElement('div');
          ripple.style.cssText = `
            position: fixed;
            left: ${rect.left + rect.width/2 - 18}px;
            top: ${rect.top + rect.height/2 - 18}px;
            width: 36px; height: 36px;
            border-radius: 50%;
            background: rgba(59, 130, 246, 0.5);
            pointer-events: none;
            z-index: 2147483647;
            animation: deepagents-ripple 0.6s ease-out forwards;
          `;
          
          if (!document.getElementById('deepagents-click-style')) {
            const style = document.createElement('style');
            style.id = 'deepagents-click-style';
            style.textContent = `
              @keyframes deepagents-ripple {
                0% { transform: scale(0); opacity: 1; }
                100% { transform: scale(2); opacity: 0; }
              }
            `;
            document.head.appendChild(style);
          }
          
          document.body.appendChild(ripple);
          setTimeout(() => ripple.remove(), 600);
        }
        
        const element = resolveTarget();
        if (!element || !(element instanceof HTMLElement)) {
          return { success: false, error: 'Element not found' };
        }
        
        function dispatchPointerEvent(type, init) {
          if (typeof PointerEvent !== 'function') return;
          element.dispatchEvent(new PointerEvent(type, init));
        }

        function dispatchMouseEvent(type, init) {
          element.dispatchEvent(new MouseEvent(type, init));
        }

        // 滚动到视图中心（避免 smooth 导致时序不稳定）
        element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'auto' });
        
        // 等待滚动完成后执行点击
        return new Promise(resolve => {
          setTimeout(() => {
            const rect = element.getBoundingClientRect();
            const clientX = Math.round(rect.left + rect.width / 2);
            const clientY = Math.round(rect.top + rect.height / 2);

            const hoverInit = {
              bubbles: true,
              cancelable: true,
              view: window,
              clientX,
              clientY
            };
            const pressInit = {
              ...hoverInit,
              button: 0,
              buttons: 1
            };
            const releaseInit = {
              ...hoverInit,
              button: 0,
              buttons: 0
            };

            // 显示点击效果
            showRippleEffect(element);

            // 先聚焦，确保键盘/表单状态一致
            try {
              element.focus({ preventScroll: true });
            } catch {
              element.focus();
            }

            // 完整鼠标事件链，提升对 SPA 框架兼容性
            dispatchPointerEvent('pointerover', { ...hoverInit, pointerId: 1, pointerType: 'mouse', isPrimary: true });
            dispatchMouseEvent('mouseover', hoverInit);
            dispatchPointerEvent('pointermove', { ...hoverInit, pointerId: 1, pointerType: 'mouse', isPrimary: true });
            dispatchMouseEvent('mousemove', hoverInit);
            dispatchPointerEvent('pointerdown', { ...pressInit, pointerId: 1, pointerType: 'mouse', isPrimary: true });
            dispatchMouseEvent('mousedown', pressInit);
            dispatchPointerEvent('pointerup', { ...releaseInit, pointerId: 1, pointerType: 'mouse', isPrimary: true });
            dispatchMouseEvent('mouseup', releaseInit);

            let nativeClicked = false;
            if (typeof element.click === 'function') {
              try {
                element.click();
                nativeClicked = true;
              } catch {
                nativeClicked = false;
              }
            }
            if (!nativeClicked) {
              dispatchMouseEvent('click', releaseInit);
            }
            
            resolve({
              success: true,
              tag: element.tagName.toLowerCase(),
              text: (element.innerText || element.value || '').slice(0, 50)
            });
          }, 180);
        });
      },
      args: [ref, index, selector, x, y, CLICK_ID_ATTR, showEffect]
    });
    
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 填写元素（支持四种定位策略）
 */
async function fillElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab?.id) {
    return { success: false, error: 'No active tab found' };
  }
  
  // 处理参数，确保可序列化
  const ref = params.ref || '';  // ref 参数（如 "e0", "e1"）
  const index = params.index ?? -1;
  const selector = params.selector || '';
  const text = params.text || '';
  const clear = params.clear !== false;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, idx, sel, value, shouldClear, clickIdAttr) => {
        function querySelectorDeep(root, selector) {
          if (!selector) return null;
          let found = null;
          try {
            found = root.querySelector(selector);
          } catch {
            return null;
          }
          if (found) return found;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              found = querySelectorDeep(el.shadowRoot, selector);
              if (found) return found;
            }
          }
          return null;
        }

        function findByRef(root, targetRef) {
          if (!targetRef) return null;
          const direct = root.querySelector(`[data-da-ref="${targetRef}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByRef(el.shadowRoot, targetRef);
              if (found) return found;
            }
          }
          return null;
        }

        function findByIndex(root, targetIndex) {
          if (targetIndex < 0) return null;
          const direct = root.querySelector(`[${clickIdAttr}="${targetIndex}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByIndex(el.shadowRoot, targetIndex);
              if (found) return found;
            }
          }
          return null;
        }

        // 四种定位策略（按优先级）
        let element;
        if (refId && refId.length > 0) {
          const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
          element = findByRef(document, normalizedRef);  // byRef
        } else if (sel && sel.length > 0) {
          element = querySelectorDeep(document, sel);  // bySelector
        } else if (idx >= 0) {
          element = findByIndex(document, idx);  // byIndex
        }
        
        if (!element) {
          return { success: false, error: 'Element not found' };
        }
        
        // 滚动到视图
        element.scrollIntoView({ block: 'center', behavior: 'smooth' });
        
        return new Promise(resolve => {
          setTimeout(() => {
            // 聚焦元素
            element.focus();
            
            // 清空并填写
            if (shouldClear) {
              if (element.contentEditable === 'true') {
                element.innerText = '';
              } else {
                element.value = '';
              }
            }
            
            // 支持 contenteditable 元素
            if (element.contentEditable === 'true') {
              element.innerText = value;
            } else {
              element.value = value;
            }
            
            // 触发输入事件
            element.dispatchEvent(new Event('input', { bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
            
            resolve({ success: true, tag: element.tagName.toLowerCase() });
          }, 300);
        });
      },
      args: [ref, index, selector, text, clear, CLICK_ID_ATTR]
    });
    
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取元素文本
 */
async function getElementText(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab?.id) {
    return { success: false, error: 'No active tab found' };
  }
  
  // 处理参数，确保可序列化
  const ref = params.ref || '';  // ref 参数（如 "e0", "e1"）
  const selector = params.selector || '';
  const index = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        function querySelectorDeep(root, selector) {
          if (!selector) return null;
          let found = null;
          try {
            found = root.querySelector(selector);
          } catch {
            return null;
          }
          if (found) return found;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              found = querySelectorDeep(el.shadowRoot, selector);
              if (found) return found;
            }
          }
          return null;
        }

        function findByRef(root, targetRef) {
          if (!targetRef) return null;
          const direct = root.querySelector(`[data-da-ref="${targetRef}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByRef(el.shadowRoot, targetRef);
              if (found) return found;
            }
          }
          return null;
        }

        function findByIndex(root, targetIndex) {
          if (targetIndex < 0) return null;
          const direct = root.querySelector(`[${clickIdAttr}="${targetIndex}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByIndex(el.shadowRoot, targetIndex);
              if (found) return found;
            }
          }
          return null;
        }

        // 四种定位策略（按优先级）
        let element;
        if (refId && refId.length > 0) {
          const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
          element = findByRef(document, normalizedRef);  // byRef
        } else if (sel && sel.length > 0) {
          element = querySelectorDeep(document, sel);  // bySelector
        } else if (idx >= 0) {
          element = findByIndex(document, idx);  // byIndex
        }
        
        if (!element) {
          return { success: false, error: 'Element not found' };
        }
        
        return { 
          success: true, 
          text: element.innerText || element.value || element.textContent || '' 
        };
      },
      args: [ref, selector, index, CLICK_ID_ATTR]
    });
    
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 执行 JavaScript
 */
async function executeJS(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab?.id) {
    return { success: false, error: 'No active tab found' };
  }
  
  const { code } = params;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (jsCode) => {
        try {
          const result = eval(jsCode);
          return { success: true, result: result };
        } catch (e) {
          return { success: false, error: e.message };
        }
      },
      args: [code]
    });
    
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取所有标签页
 */
async function getTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    return {
      success: true,
      tabs: tabs.map((tab, idx) => ({
        index: idx,
        id: tab.id,
        title: tab.title || '',
        url: tab.url || '',
        active: tab.active
      }))
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 切换标签页
 */
async function switchTab(params) {
  const { tabId, index } = params;
  
  try {
    if (tabId) {
      await chrome.tabs.update(tabId, { active: true });
    } else if (typeof index === 'number') {
      const tabs = await chrome.tabs.query({});
      if (tabs[index]) {
        await chrome.tabs.update(tabs[index].id, { active: true });
      } else {
        return { success: false, error: `Tab index ${index} not found` };
      }
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取当前页面信息
 */
async function getPageInfo(params = {}) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab) {
    return { success: false, error: 'No active tab found' };
  }

  const info = {
    success: true,
    title: tab.title || '',
    url: tab.url || '',
    id: tab.id
  };

  if (params.type === 'title') {
    return { success: true, title: info.title };
  }
  if (params.type === 'url') {
    return { success: true, url: info.url };
  }

  return info;
}

/**
 * 滚动页面
 */
async function scrollPage(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab?.id) {
    return { success: false, error: 'No active tab found' };
  }
  
  const { direction = 'down', amount = 500 } = params;
  
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (dir, amt) => {
        const amount = Number(amt) || 500;
        let top = 0;
        let left = 0;

        if (dir === 'up') top = -amount;
        else if (dir === 'down') top = amount;
        else if (dir === 'left') left = -amount;
        else if (dir === 'right') left = amount;
        else top = amount;

        window.scrollBy({ top, left, behavior: 'smooth' });
      },
      args: [direction, amount]
    });
    
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// ============================================================================
// Snapshot - 获取带 refs 的可访问性树（参考 agent-browser）
// ============================================================================

/**
 * 获取页面快照（可访问性树 + refs）
 * 这是 AI 最推荐的工作流：先 snapshot 获取 refs，再用 refs 操作元素
 */
async function getSnapshot(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab?.id) {
    return { success: false, error: 'No active tab found' };
  }
  
  const {
    interactive = true,
    compact = true,
    depth = 6,
    selector = '',
    maxRefs = 80,
    maxChars = 12000,
    cursor = false,
    inView
  } = params;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (clickIdAttr, refPrefix, opts) => {
        const interactive = opts.interactive !== false;
        const compact = opts.compact !== false;
        const maxDepth = Number.isFinite(opts.depth) ? Math.max(0, opts.depth) : 6;
        const maxRefs = Number.isFinite(opts.maxRefs) ? Math.max(1, opts.maxRefs) : 80;
        const maxChars = Number.isFinite(opts.maxChars) ? Math.max(200, opts.maxChars) : 12000;
        const selector = typeof opts.selector === 'string' ? opts.selector : '';
        const includeCursor = opts.cursor === true;
        // Default: viewport-filtered for full page; selector mode defaults to full subtree.
        const inView = typeof opts.inView === 'boolean' ? opts.inView : selector.length === 0;

        const INTERACTIVE_ROLES = new Set([
          'button', 'link', 'textbox', 'checkbox', 'radio', 'combobox', 'listbox',
          'menuitem', 'option', 'searchbox', 'slider', 'spinbutton', 'switch', 'tab', 'treeitem'
        ]);
        const CONTENT_ROLES = new Set([
          'heading', 'cell', 'gridcell', 'columnheader', 'rowheader', 'listitem',
          'article', 'region', 'main', 'navigation'
        ]);
        const STRUCTURAL_ROLES = new Set([
          'generic', 'group', 'list', 'table', 'row', 'rowgroup', 'grid',
          'treegrid', 'menu', 'menubar', 'toolbar', 'tablist', 'tree',
          'directory', 'document', 'application', 'presentation', 'none'
        ]);

        function normalizeText(text, maxLen = 80) {
          if (!text) return '';
          const normalized = text.replace(/\s+/g, ' ').trim();
          if (!normalized) return '';
          if (normalized.length <= maxLen) return normalized;
          return `${normalized.slice(0, maxLen)}...`;
        }

        function walkRoots(root, visitor) {
          visitor(root);
          const all = root.querySelectorAll ? root.querySelectorAll('*') : [];
          for (const el of all) {
            if (el.shadowRoot) {
              walkRoots(el.shadowRoot, visitor);
            }
          }
        }

        function querySelectorDeep(root, cssSelector) {
          if (!cssSelector) return null;
          try {
            const direct = root.querySelector(cssSelector);
            if (direct) return direct;
          } catch {
            return null;
          }

          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = querySelectorDeep(el.shadowRoot, cssSelector);
              if (found) return found;
            }
          }
          return null;
        }

        function getRole(el) {
          const explicitRole = (el.getAttribute('role') || '').trim().toLowerCase();
          if (explicitRole) return explicitRole;

          const tag = el.tagName.toUpperCase();
          if (tag === 'INPUT') {
            const type = (el.type || '').toLowerCase();
            if (type === 'checkbox') return 'checkbox';
            if (type === 'radio') return 'radio';
            if (type === 'submit' || type === 'button') return 'button';
            if (type === 'search') return 'searchbox';
            return 'textbox';
          }

          const tagRoles = {
            A: 'link', BUTTON: 'button', TEXTAREA: 'textbox', SELECT: 'combobox',
            IMG: 'img', H1: 'heading', H2: 'heading', H3: 'heading',
            H4: 'heading', H5: 'heading', H6: 'heading', NAV: 'navigation',
            MAIN: 'main', HEADER: 'banner', FOOTER: 'contentinfo', ASIDE: 'complementary',
            ARTICLE: 'article', SECTION: 'region', FORM: 'form', TABLE: 'table',
            TR: 'row', TH: 'columnheader', TD: 'cell', UL: 'list',
            OL: 'list', LI: 'listitem', DIALOG: 'dialog'
          };

          if (el.isContentEditable) return 'textbox';
          return tagRoles[tag] || 'generic';
        }

        function getOwnText(el) {
          let text = '';
          for (const node of el.childNodes) {
            if (node.nodeType === Node.TEXT_NODE && node.textContent) {
              text += ` ${node.textContent}`;
            }
          }
          return normalizeText(text, 60);
        }

        function getName(el, role, isInteractive) {
          const ariaLabel = normalizeText(el.getAttribute('aria-label') || '', 80);
          if (ariaLabel) return ariaLabel;

          const labelledBy = (el.getAttribute('aria-labelledby') || '').trim();
          if (labelledBy) {
            const labels = labelledBy
              .split(/\s+/)
              .map(id => document.getElementById(id)?.textContent || '')
              .map(text => normalizeText(text, 60))
              .filter(Boolean);
            if (labels.length > 0) {
              return normalizeText(labels.join(' '), 80);
            }
          }

          if (el.id) {
            const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
            if (label?.textContent) {
              const text = normalizeText(label.textContent, 80);
              if (text) return text;
            }
          }

          const attrCandidates = [
            el.placeholder,
            el.alt,
            el.title,
            el.getAttribute('aria-description'),
            el.getAttribute('name')
          ];
          for (const candidate of attrCandidates) {
            const text = normalizeText(candidate || '', 80);
            if (text) return text;
          }

          if ((el.type === 'submit' || el.type === 'button') && el.value) {
            const text = normalizeText(el.value, 80);
            if (text) return text;
          }

          const ownText = getOwnText(el);
          if (ownText) return ownText;

          const text = normalizeText(el.innerText || el.textContent || '', 80);
          if (!text) return '';
          if (isInteractive) return text;

          // In non-interactive snapshots, only keep descendant text for leaf-ish/content nodes.
          if (!interactive) {
            const childCount = (el.children?.length || 0) + (el.shadowRoot?.children?.length || 0);
            if (childCount === 0) return text;
            if (CONTENT_ROLES.has(role) && childCount <= 4) return text;
            if (!compact && childCount <= 2 && text.length <= 60) return text;
          }

          return '';
        }

        function isVisible(el, checkViewport) {
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return false;
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
            return false;
          }
          if (!checkViewport) return true;
          return (
            rect.bottom > 0 &&
            rect.right > 0 &&
            rect.top < window.innerHeight &&
            rect.left < window.innerWidth
          );
        }

        function isInteractive(el, role) {
          if (INTERACTIVE_ROLES.has(role)) return true;
          const tag = el.tagName.toUpperCase();
          if (['A', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return true;
          if (el.isContentEditable) return true;

          const tabindex = el.getAttribute('tabindex');
          if (tabindex !== null && Number.parseInt(tabindex, 10) >= 0) return true;

          if (typeof el.onclick === 'function' || el.hasAttribute('onclick')) return true;
          if (includeCursor && window.getComputedStyle(el).cursor === 'pointer') return true;
          return false;
        }

        function getChildren(el) {
          const children = [...el.children];
          if (el.shadowRoot) {
            children.push(...el.shadowRoot.children);
          }
          return children;
        }

        // 清除旧 ref，覆盖主 DOM + open shadow roots
        walkRoots(document, (root) => {
          root.querySelectorAll(`[${clickIdAttr}]`).forEach(el => {
            el.removeAttribute(clickIdAttr);
          });
          root.querySelectorAll('[data-da-ref]').forEach(el => {
            el.removeAttribute('data-da-ref');
          });
        });

        const refs = {};
        const roleNameCounts = new Map();
        const roleNameRefs = new Map();
        let refIndex = 0;
        let omitted = 0;

        function assignRef(el, role, name) {
          if (refIndex >= maxRefs) {
            omitted += 1;
            return null;
          }

          const ref = `${refPrefix}${refIndex}`;
          const key = `${role}:${name || ''}`;
          const nth = roleNameCounts.get(key) || 0;
          roleNameCounts.set(key, nth + 1);

          const existingRefs = roleNameRefs.get(key) || [];
          existingRefs.push(ref);
          roleNameRefs.set(key, existingRefs);

          el.setAttribute(clickIdAttr, String(refIndex));
          el.setAttribute('data-da-ref', ref);
          refs[ref] = {
            index: refIndex,
            role,
            name,
            tag: el.tagName.toLowerCase(),
            type: el.type || null,
            href: el.href || null,
            nth
          };
          refIndex += 1;
          return { ref, nth };
        }

        function buildNode(el, currentDepth = 0) {
          if (!el || el.nodeType !== 1) return null;
          if (currentDepth > maxDepth) return null;
          if (!isVisible(el, inView)) return null;

          const role = getRole(el);
          const interactiveNode = isInteractive(el, role);
          const name = getName(el, role, interactiveNode);
          const children = [];
          const depthFreeWrapper = compact && STRUCTURAL_ROLES.has(role) && !interactiveNode && !name;

          for (const child of getChildren(el)) {
            // Keep deep business content reachable under fixed depth budgets by
            // not counting empty structural wrappers as an extra depth level.
            const nextDepth = depthFreeWrapper ? currentDepth : currentDepth + 1;
            const childNode = buildNode(child, nextDepth);
            if (childNode) {
              if (Array.isArray(childNode)) children.push(...childNode);
              else children.push(childNode);
            }
          }

          const contentNode = CONTENT_ROLES.has(role) && !!name;
          const shouldKeepInInteractiveMode = interactiveNode || contentNode || children.length > 0;
          if (interactive && !shouldKeepInInteractiveMode) return null;

          if (compact && STRUCTURAL_ROLES.has(role) && !interactiveNode && !name) {
            if (children.length === 0) return null;
            if (children.length === 1) return children[0];
            return children;
          }

          const node = { role };
          if (name) node.name = name;

          if (interactiveNode) {
            const refInfo = assignRef(el, role, name);
            if (refInfo) {
              node.ref = refInfo.ref;
              if (refInfo.nth > 0) node.nth = refInfo.nth;
            }
          }

          if (role === 'heading') {
            const level = el.tagName.match(/^H([1-6])$/)?.[1];
            if (level) node.level = Number.parseInt(level, 10);
          }
          if (role === 'checkbox' || role === 'radio') {
            node.checked = el.checked === true;
          }
          if (el.disabled) node.disabled = true;
          if (el.href) node.href = normalizeText(el.href, 60);

          if (children.length > 0) node.children = children;

          // Collapse noisy single-child chains like generic "..." -> generic "..."
          if (
            node.children &&
            node.children.length === 1 &&
            !node.ref &&
            node.level === undefined &&
            node.checked === undefined &&
            !node.disabled &&
            !node.href
          ) {
            const onlyChild = node.children[0];
            if (
              onlyChild &&
              !Array.isArray(onlyChild) &&
              onlyChild.role === node.role &&
              (onlyChild.name || '') === (node.name || '')
            ) {
              return onlyChild;
            }
          }

          return node;
        }

        function formatTree(node, indent = 0) {
          if (!node) return '';
          if (Array.isArray(node)) {
            return node.map(child => formatTree(child, indent)).filter(Boolean).join('\n');
          }

          const prefix = '  '.repeat(indent);
          let line = `${prefix}- ${node.role}`;
          if (node.name) line += ` "${node.name}"`;
          if (node.ref) line += ` [ref=@${node.ref}]`;
          if (node.nth !== undefined) line += ` [nth=${node.nth}]`;
          if (node.level) line += ` [level=${node.level}]`;
          if (node.checked !== undefined) line += ` [checked=${node.checked}]`;
          if (node.disabled) line += ' [disabled]';
          if (node.href) line += ` [href=${node.href}]`;

          if (!node.children || node.children.length === 0) return line;
          const childLines = node.children
            .map(child => formatTree(child, indent + 1))
            .filter(Boolean)
            .join('\n');
          return childLines ? `${line}\n${childLines}` : line;
        }

        const root = selector ? querySelectorDeep(document, selector) : document.body;
        if (!root) {
          return { success: false, error: selector ? `Root selector not found: ${selector}` : 'Root element not found' };
        }

        const tree = buildNode(root, 0);
        let snapshot = formatTree(tree).trim();
        if (!snapshot) snapshot = interactive ? '(no interactive elements)' : '(empty snapshot)';

        if (includeCursor) {
          const cursorLines = [];
          const seenText = new Set();
          const maxCursorItems = 30;
          walkRoots(document, (rootNode) => {
            if (cursorLines.length >= maxCursorItems) return;
            const all = rootNode.querySelectorAll('*');
            for (const el of all) {
              if (cursorLines.length >= maxCursorItems) break;
              if (!isVisible(el)) continue;
              if (el.hasAttribute('data-da-ref')) continue;

              const hasCursorPointer = window.getComputedStyle(el).cursor === 'pointer';
              const hasOnClick = el.hasAttribute('onclick') || typeof el.onclick === 'function';
              const tabindex = el.getAttribute('tabindex');
              const hasTabIndex = tabindex !== null && tabindex !== '-1';

              if (!hasCursorPointer && !hasOnClick && !hasTabIndex) continue;

              const text = normalizeText(el.innerText || el.textContent || '', 70);
              if (!text || seenText.has(text.toLowerCase())) continue;
              seenText.add(text.toLowerCase());

              let cursorRef = null;
              if (refIndex < maxRefs) {
                const refInfo = assignRef(el, 'clickable', text);
                cursorRef = refInfo?.ref || null;
              }

              const hints = [];
              if (hasCursorPointer) hints.push('cursor:pointer');
              if (hasOnClick) hints.push('onclick');
              if (hasTabIndex) hints.push('tabindex');

              let line = `- clickable "${text}"`;
              if (cursorRef) line += ` [ref=@${cursorRef}]`;
              if (hints.length > 0) line += ` [${hints.join(', ')}]`;
              cursorLines.push(line);
            }
          });

          if (cursorLines.length > 0) {
            snapshot += `\n# Cursor-interactive elements:\n${cursorLines.join('\n')}`;
          }
        }

        const rawChars = snapshot.length;
        let truncatedByChars = false;
        if (snapshot.length > maxChars) {
          const budget = Math.max(0, maxChars - 40);
          snapshot = `${snapshot.slice(0, budget).trimEnd()}\n... [truncated by maxChars=${maxChars}]`;
          truncatedByChars = true;
        }

        for (const [key, ids] of roleNameRefs.entries()) {
          if (ids.length <= 1) {
            const ref = ids[0];
            if (refs[ref]) {
              delete refs[ref].nth;
            }
          }
        }

        const refCount = Object.keys(refs).length;
        const stats = {
          chars: snapshot.length,
          rawChars,
          tokens: Math.ceil(snapshot.length / 4),
          interactive: refCount,
          truncated: omitted > 0 || truncatedByChars,
          truncatedByChars,
          omitted
        };

        return {
          success: true,
          snapshot,
          refs,
          refCount,
          url: window.location.href,
          title: document.title,
          stats
        };
      },
      args: [CLICK_ID_ATTR, REF_PREFIX, { interactive, compact, depth, selector, maxRefs, maxChars, cursor, inView }]
    });
    
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// ============================================================================
// 新增命令实现
// ============================================================================

/**
 * 双击元素
 */
async function dblclickElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const idx = params.index ?? -1;
  const sel = params.selector || '';
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, idx, sel, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: false, error: 'Element not found' };
        
        element.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return new Promise(resolve => {
          setTimeout(() => {
            element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window }));
            resolve({ success: true, tag: element.tagName.toLowerCase() });
          }, 300);
        });
      },
      args: [refId, idx, sel, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 输入文本（不清空，追加）
 */
async function typeElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  const text = params.text || '';
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, value, clickIdAttr) => {
        function querySelectorDeep(root, selector) {
          if (!selector) return null;
          let found = null;
          try {
            found = root.querySelector(selector);
          } catch {
            return null;
          }
          if (found) return found;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              found = querySelectorDeep(el.shadowRoot, selector);
              if (found) return found;
            }
          }
          return null;
        }

        function findByRef(root, targetRef) {
          if (!targetRef) return null;
          const direct = root.querySelector(`[data-da-ref="${targetRef}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByRef(el.shadowRoot, targetRef);
              if (found) return found;
            }
          }
          return null;
        }

        function findByIndex(root, targetIndex) {
          if (targetIndex < 0) return null;
          const direct = root.querySelector(`[${clickIdAttr}="${targetIndex}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByIndex(el.shadowRoot, targetIndex);
              if (found) return found;
            }
          }
          return null;
        }

        let element;
        if (refId) {
          const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
          element = findByRef(document, normalizedRef);
        } else if (sel) {
          element = querySelectorDeep(document, sel);
        } else if (idx >= 0) {
          element = findByIndex(document, idx);
        }
        
        if (!element) return { success: false, error: 'Element not found' };
        
        element.focus();
        // 追加输入
        if (element.contentEditable === 'true') {
          element.innerText += value;
        } else {
          element.value += value;
        }
        element.dispatchEvent(new Event('input', { bubbles: true }));
        return { success: true };
      },
      args: [refId, sel, idx, text, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 高级文本输入 - 支持富文本编辑器
 * 使用模拟真实键盘输入和 execCommand/InputEvent 来处理各种编辑器
 */
async function inputTextAdvanced(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  const text = params.text || '';
  const clear = params.clear === true;
  const delay = params.delay || 10; // 每个字符之间的延迟（毫秒）
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: async (refId, sel, idx, value, shouldClear, charDelay, clickIdAttr) => {
        // 查找元素
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: false, error: 'Element not found' };
        
        // 查找实际的可编辑元素（可能是子元素）
        function findEditableElement(el) {
          // 如果元素本身是可编辑的
          if (el.contentEditable === 'true' || el.isContentEditable) {
            return el;
          }
          if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
            return el;
          }
          // 查找子元素中的可编辑区域
          const editableChild = el.querySelector('[contenteditable="true"]');
          if (editableChild) return editableChild;
          // 查找 input 或 textarea
          const inputChild = el.querySelector('input, textarea');
          if (inputChild) return inputChild;
          // 查找带有特定 role 的元素
          const textboxChild = el.querySelector('[role="textbox"]');
          if (textboxChild) return textboxChild;
          // 返回原元素
          return el;
        }
        
        const editableEl = findEditableElement(element);
        
        // 滚动到视图
        editableEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
        
        // 等待滚动完成
        await new Promise(resolve => setTimeout(resolve, 200));
        
        // 点击元素获取焦点
        editableEl.click();
        editableEl.focus();
        
        // 等待焦点获取
        await new Promise(resolve => setTimeout(resolve, 100));
        
        // 判断是否是 contentEditable 元素
        const isContentEditable = editableEl.contentEditable === 'true' || editableEl.isContentEditable;
        const isInputOrTextarea = editableEl.tagName === 'INPUT' || editableEl.tagName === 'TEXTAREA';
        
        // 清空内容（如果需要）
        if (shouldClear) {
          if (isContentEditable) {
            // 全选并删除
            document.execCommand('selectAll', false, null);
            document.execCommand('delete', false, null);
          } else if (isInputOrTextarea) {
            editableEl.value = '';
            editableEl.dispatchEvent(new Event('input', { bubbles: true }));
          }
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        
        // 模拟键盘输入
        async function simulateKeyboardInput(text) {
          for (const char of text) {
            // 创建并触发 keydown 事件
            const keydownEvent = new KeyboardEvent('keydown', {
              key: char,
              code: `Key${char.toUpperCase()}`,
              charCode: char.charCodeAt(0),
              keyCode: char.charCodeAt(0),
              which: char.charCodeAt(0),
              bubbles: true,
              cancelable: true
            });
            editableEl.dispatchEvent(keydownEvent);
            
            // 创建并触发 keypress 事件
            const keypressEvent = new KeyboardEvent('keypress', {
              key: char,
              code: `Key${char.toUpperCase()}`,
              charCode: char.charCodeAt(0),
              keyCode: char.charCodeAt(0),
              which: char.charCodeAt(0),
              bubbles: true,
              cancelable: true
            });
            editableEl.dispatchEvent(keypressEvent);
            
            // 使用 execCommand 或直接插入字符
            if (isContentEditable) {
              // 尝试使用 execCommand 插入文本
              const inserted = document.execCommand('insertText', false, char);
              if (!inserted) {
                // 如果 execCommand 失败，使用 InputEvent
                const inputEvent = new InputEvent('beforeinput', {
                  inputType: 'insertText',
                  data: char,
                  bubbles: true,
                  cancelable: true
                });
                editableEl.dispatchEvent(inputEvent);
                
                // 手动插入文本到选区
                const selection = window.getSelection();
                if (selection.rangeCount > 0) {
                  const range = selection.getRangeAt(0);
                  range.deleteContents();
                  const textNode = document.createTextNode(char);
                  range.insertNode(textNode);
                  range.setStartAfter(textNode);
                  range.setEndAfter(textNode);
                  selection.removeAllRanges();
                  selection.addRange(range);
                }
              }
            } else if (isInputOrTextarea) {
              // 对于 input/textarea，直接追加值
              const start = editableEl.selectionStart;
              const end = editableEl.selectionEnd;
              const currentValue = editableEl.value;
              editableEl.value = currentValue.substring(0, start) + char + currentValue.substring(end);
              editableEl.selectionStart = editableEl.selectionEnd = start + 1;
            }
            
            // 触发 input 事件
            const inputEvent = new InputEvent('input', {
              inputType: 'insertText',
              data: char,
              bubbles: true,
              cancelable: true
            });
            editableEl.dispatchEvent(inputEvent);
            
            // 创建并触发 keyup 事件
            const keyupEvent = new KeyboardEvent('keyup', {
              key: char,
              code: `Key${char.toUpperCase()}`,
              charCode: char.charCodeAt(0),
              keyCode: char.charCodeAt(0),
              which: char.charCodeAt(0),
              bubbles: true,
              cancelable: true
            });
            editableEl.dispatchEvent(keyupEvent);
            
            // 字符间延迟
            if (charDelay > 0) {
              await new Promise(resolve => setTimeout(resolve, charDelay));
            }
          }
        }
        
        await simulateKeyboardInput(value);
        
        // 触发最终的 change 事件
        editableEl.dispatchEvent(new Event('change', { bubbles: true }));
        
        return { 
          success: true, 
          tag: editableEl.tagName.toLowerCase(),
          isContentEditable,
          textLength: value.length
        };
      },
      args: [refId, sel, idx, text, clear, delay, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * Shadow DOM 输入 - 专门处理 Shadow DOM 中的输入元素（如 Gemini、Notion 等）
 * 通过递归遍历 Shadow DOM 来查找可编辑元素
 */
async function shadowDOMInput(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const text = params.text || '';
  const clear = params.clear === true;
  const selector = params.selector || '';
  const submit = params.submit === true;
  const submitMode = params.submitMode || 'auto';
  const retry = Number.isFinite(params.retry) ? Math.max(0, params.retry) : 2;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: async (inputText, shouldClear, customSelector, shouldSubmit, requestedMode, maxRetry) => {
        const mode = ['auto', 'enter', 'ctrl-enter'].includes(requestedMode) ? requestedMode : 'auto';
        const retries = Number.isFinite(maxRetry) ? Math.max(0, maxRetry) : 2;

        function sleep(ms) {
          return new Promise(resolve => setTimeout(resolve, ms));
        }

        function isVisible(el) {
          if (!el) return false;
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return false;
          const style = window.getComputedStyle(el);
          return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
        }

        function querySelectorDeep(root, selector) {
          if (!selector) return null;
          let result = null;
          try {
            result = root.querySelector(selector);
          } catch {
            return null;
          }
          if (result) return result;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              result = querySelectorDeep(el.shadowRoot, selector);
              if (result) return result;
            }
          }
          return null;
        }

        function querySelectorAllDeep(root, selector, results = []) {
          let found = [];
          try {
            found = [...root.querySelectorAll(selector)];
          } catch {
            return results;
          }
          results.push(...found);

          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              querySelectorAllDeep(el.shadowRoot, selector, results);
            }
          }
          return results;
        }

        function getDeepActiveElement() {
          let active = document.activeElement;
          while (active && active.shadowRoot && active.shadowRoot.activeElement) {
            active = active.shadowRoot.activeElement;
          }
          return active;
        }

        function isEditable(el) {
          if (!el) return false;
          if (el.isContentEditable || el.contentEditable === 'plaintext-only') return true;
          if (el.tagName === 'TEXTAREA') return true;
          if (el.tagName === 'INPUT') return !['checkbox', 'radio', 'file', 'button', 'submit'].includes((el.type || '').toLowerCase());
          if ((el.getAttribute('role') || '').toLowerCase() === 'textbox') return true;
          return false;
        }

        function scoreEditable(el, deepActive) {
          let score = 0;
          if (!isVisible(el)) score -= 100;
          if (el === deepActive) score += 120;
          if (el.isContentEditable) score += 40;
          if (el.tagName === 'TEXTAREA') score += 30;
          if (el.tagName === 'INPUT') score += 20;
          if ((el.getAttribute('role') || '').toLowerCase() === 'textbox') score += 20;
          if (el.getRootNode() instanceof ShadowRoot) score += 10;

          const hint = `${el.getAttribute('aria-label') || ''} ${el.getAttribute('placeholder') || ''}`.toLowerCase();
          if (hint.includes('message') || hint.includes('send') || hint.includes('输入') || hint.includes('消息')) {
            score += 30;
          }

          if (el.readOnly || el.disabled) score -= 60;
          return score;
        }

        function resolveEditableCandidate() {
          if (customSelector) {
            const custom = querySelectorDeep(document, customSelector);
            if (custom) return { element: custom, foundBy: 'custom-selector', candidateCount: 1 };
          }

          const deepActive = getDeepActiveElement();
          if (isEditable(deepActive)) {
            return { element: deepActive, foundBy: 'deep-active', candidateCount: 1 };
          }

          const selectors = [
            '[contenteditable="true"]',
            '[contenteditable="plaintext-only"]',
            'textarea',
            'input[type="text"]',
            'input:not([type])',
            '[role="textbox"]',
            '.ql-editor',
            '.ProseMirror',
            '[data-placeholder]',
            'rich-textarea',
            'div[aria-label*="message" i]',
            'div[aria-label*="输入" i]',
            'textarea[placeholder*="message" i]',
            'textarea[placeholder*="输入" i]'
          ];

          const seen = new Set();
          const candidates = [];
          for (const selector of selectors) {
            for (const el of querySelectorAllDeep(document, selector)) {
              if (seen.has(el)) continue;
              seen.add(el);
              if (!isEditable(el)) continue;
              candidates.push(el);
            }
          }

          candidates.sort((a, b) => scoreEditable(b, deepActive) - scoreEditable(a, deepActive));
          return {
            element: candidates[0] || null,
            foundBy: candidates[0] ? 'candidate-ranked' : 'none',
            candidateCount: candidates.length
          };
        }

        function insertText(element, value, clearFirst) {
          const isContentEditable = element.isContentEditable || element.contentEditable === 'plaintext-only';
          const isInputOrTextarea = element.tagName === 'TEXTAREA' || element.tagName === 'INPUT';

          if (clearFirst) {
            if (isInputOrTextarea) {
              element.value = '';
              element.dispatchEvent(new Event('input', { bubbles: true }));
            } else if (isContentEditable) {
              const sel = window.getSelection();
              const range = document.createRange();
              range.selectNodeContents(element);
              sel.removeAllRanges();
              sel.addRange(range);
              if (document.execCommand) {
                document.execCommand('delete', false, null);
              } else {
                element.textContent = '';
              }
            }
          }

          if (isInputOrTextarea) {
            if (typeof element.setRangeText === 'function' && !clearFirst) {
              const start = element.selectionStart ?? element.value.length;
              const end = element.selectionEnd ?? element.value.length;
              element.setRangeText(value, start, end, 'end');
            } else {
              element.value = clearFirst ? value : `${element.value || ''}${value}`;
            }
            element.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: value, bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
            return { isContentEditable: false };
          }

          if (isContentEditable) {
            let inserted = false;
            if (document.execCommand) {
              inserted = document.execCommand('insertText', false, value);
            }
            if (!inserted) {
              element.dispatchEvent(new InputEvent('beforeinput', {
                inputType: 'insertText',
                data: value,
                bubbles: true,
                cancelable: true
              }));
              const selection = window.getSelection();
              if (selection && selection.rangeCount > 0) {
                const range = selection.getRangeAt(0);
                range.deleteContents();
                const textNode = document.createTextNode(value);
                range.insertNode(textNode);
                range.setStartAfter(textNode);
                range.collapse(true);
                selection.removeAllRanges();
                selection.addRange(range);
              } else {
                element.textContent = `${element.textContent || ''}${value}`;
              }
            }
            element.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: value, bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
            return { isContentEditable: true };
          }

          return null;
        }

        function triggerEnter(element, withCtrl = false) {
          const eventInit = {
            key: 'Enter',
            code: 'Enter',
            keyCode: 13,
            which: 13,
            bubbles: true,
            cancelable: true,
            ctrlKey: withCtrl,
            metaKey: false,
            shiftKey: false,
            altKey: false
          };
          element.dispatchEvent(new KeyboardEvent('keydown', eventInit));
          element.dispatchEvent(new KeyboardEvent('keypress', eventInit));
          element.dispatchEvent(new KeyboardEvent('keyup', eventInit));
        }

        function findSubmitButtonNear(element) {
          const candidates = [];
          const selectors = [
            'button[type="submit"]',
            'button[aria-label*="send" i]',
            'button[aria-label*="发送" i]',
            '[role="button"][aria-label*="send" i]',
            '[role="button"][aria-label*="发送" i]',
            '[data-testid*="send" i]',
            '[data-testid*="submit" i]'
          ];

          for (const selector of selectors) {
            const found = querySelectorAllDeep(document, selector);
            for (const el of found) {
              if (!isVisible(el) || el.disabled) continue;
              candidates.push(el);
            }
          }

          if (candidates.length === 0) return null;
          const baseRect = element.getBoundingClientRect();
          candidates.sort((a, b) => {
            const ar = a.getBoundingClientRect();
            const br = b.getBoundingClientRect();
            const ad = Math.abs(ar.top - baseRect.top) + Math.abs(ar.left - baseRect.left);
            const bd = Math.abs(br.top - baseRect.top) + Math.abs(br.left - baseRect.left);
            return ad - bd;
          });
          return candidates[0];
        }

        let lastError = 'No editable element found in page or Shadow DOM';
        let lastMeta = { foundBy: 'none', candidateCount: 0 };

        for (let attempt = 0; attempt <= retries; attempt++) {
          const candidate = resolveEditableCandidate();
          const editableElement = candidate.element;
          lastMeta = candidate;

          if (!editableElement) {
            lastError = 'No editable element found in page or Shadow DOM';
            await sleep(120);
            continue;
          }

          if (!isVisible(editableElement)) {
            editableElement.scrollIntoView({ block: 'center', behavior: 'smooth' });
            await sleep(180);
          }

          editableElement.focus();
          if (typeof editableElement.click === 'function') {
            editableElement.click();
          }
          await sleep(80);

          const writeResult = insertText(editableElement, inputText, shouldClear);
          if (!writeResult) {
            lastError = 'Target element is not editable';
            await sleep(100);
            continue;
          }

          let submitted = false;
          let submitStrategy = 'none';
          if (shouldSubmit) {
            await sleep(80);
            if (mode === 'ctrl-enter') {
              triggerEnter(editableElement, true);
              submitted = true;
              submitStrategy = 'ctrl-enter';
            } else if (mode === 'enter') {
              triggerEnter(editableElement, false);
              submitted = true;
              submitStrategy = 'enter';
            } else {
              const sendButton = findSubmitButtonNear(editableElement);
              if (sendButton && typeof sendButton.click === 'function') {
                sendButton.click();
                submitted = true;
                submitStrategy = 'button';
              } else {
                triggerEnter(editableElement, false);
                submitted = true;
                submitStrategy = 'enter-fallback';
              }
            }
          }

          return {
            success: true,
            tag: editableElement.tagName.toLowerCase(),
            isContentEditable: writeResult.isContentEditable,
            isShadowDOM: editableElement.getRootNode() instanceof ShadowRoot,
            textLength: inputText.length,
            submitted,
            submitStrategy,
            foundBy: candidate.foundBy,
            candidateCount: candidate.candidateCount || 0,
            attempts: attempt + 1
          };
        }

        return {
          success: false,
          error: lastError,
          foundBy: lastMeta.foundBy,
          candidateCount: lastMeta.candidateCount || 0,
          attempts: retries + 1,
          hint: 'Try clicking on the input area first, or provide --selector for a stable target'
        };
      },
      args: [text, clear, selector, submit, submitMode, retry]
    });
    
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 聚焦元素
 */
async function focusElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        function querySelectorDeep(root, selector) {
          if (!selector) return null;
          let found = null;
          try {
            found = root.querySelector(selector);
          } catch {
            return null;
          }
          if (found) return found;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              found = querySelectorDeep(el.shadowRoot, selector);
              if (found) return found;
            }
          }
          return null;
        }

        function findByRef(root, targetRef) {
          if (!targetRef) return null;
          const direct = root.querySelector(`[data-da-ref="${targetRef}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByRef(el.shadowRoot, targetRef);
              if (found) return found;
            }
          }
          return null;
        }

        function findByIndex(root, targetIndex) {
          if (targetIndex < 0) return null;
          const direct = root.querySelector(`[${clickIdAttr}="${targetIndex}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByIndex(el.shadowRoot, targetIndex);
              if (found) return found;
            }
          }
          return null;
        }

        let element;
        if (refId) {
          const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
          element = findByRef(document, normalizedRef);
        } else if (sel) {
          element = querySelectorDeep(document, sel);
        } else if (idx >= 0) {
          element = findByIndex(document, idx);
        }
        
        if (!element) return { success: false, error: 'Element not found' };
        
        element.scrollIntoView({ block: 'center', behavior: 'smooth' });
        element.focus();
        return { success: true, tag: element.tagName.toLowerCase() };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 悬停元素
 */
async function hoverElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        function querySelectorDeep(root, selector) {
          if (!selector) return null;
          let found = null;
          try {
            found = root.querySelector(selector);
          } catch {
            return null;
          }
          if (found) return found;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              found = querySelectorDeep(el.shadowRoot, selector);
              if (found) return found;
            }
          }
          return null;
        }

        function findByRef(root, targetRef) {
          if (!targetRef) return null;
          const direct = root.querySelector(`[data-da-ref="${targetRef}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByRef(el.shadowRoot, targetRef);
              if (found) return found;
            }
          }
          return null;
        }

        function findByIndex(root, targetIndex) {
          if (targetIndex < 0) return null;
          const direct = root.querySelector(`[${clickIdAttr}="${targetIndex}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByIndex(el.shadowRoot, targetIndex);
              if (found) return found;
            }
          }
          return null;
        }

        let element;
        if (refId) {
          const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
          element = findByRef(document, normalizedRef);
        } else if (sel) {
          element = querySelectorDeep(document, sel);
        } else if (idx >= 0) {
          element = findByIndex(document, idx);
        }
        
        if (!element) return { success: false, error: 'Element not found' };
        
        element.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return new Promise(resolve => {
          setTimeout(() => {
            const rect = element.getBoundingClientRect();
            const x = rect.left + rect.width / 2;
            const y = rect.top + rect.height / 2;
            
            element.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true, clientX: x, clientY: y }));
            element.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: x, clientY: y }));
            element.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: x, clientY: y }));
            
            resolve({ success: true, tag: element.tagName.toLowerCase() });
          }, 300);
        });
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 选择下拉选项
 */
async function selectOption(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  const { value, label } = params;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, val, lbl, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element || element.tagName !== 'SELECT') {
          return { success: false, error: 'Select element not found' };
        }
        
        // 通过 value 或 label 查找选项
        let option;
        if (val !== undefined) {
          option = Array.from(element.options).find(o => o.value === val);
        } else if (lbl !== undefined) {
          option = Array.from(element.options).find(o => o.text === lbl || o.text.includes(lbl));
        }
        
        if (!option) return { success: false, error: 'Option not found' };
        
        element.value = option.value;
        element.dispatchEvent(new Event('change', { bubbles: true }));
        return { success: true, value: option.value, text: option.text };
      },
      args: [refId, sel, idx, value, label, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 勾选复选框
 */
async function checkElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        function querySelectorDeep(root, selector) {
          if (!selector) return null;
          let found = null;
          try {
            found = root.querySelector(selector);
          } catch {
            return null;
          }
          if (found) return found;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              found = querySelectorDeep(el.shadowRoot, selector);
              if (found) return found;
            }
          }
          return null;
        }

        function findByRef(root, targetRef) {
          if (!targetRef) return null;
          const direct = root.querySelector(`[data-da-ref="${targetRef}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByRef(el.shadowRoot, targetRef);
              if (found) return found;
            }
          }
          return null;
        }

        function findByIndex(root, targetIndex) {
          if (targetIndex < 0) return null;
          const direct = root.querySelector(`[${clickIdAttr}="${targetIndex}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByIndex(el.shadowRoot, targetIndex);
              if (found) return found;
            }
          }
          return null;
        }

        let element;
        if (refId) {
          const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
          element = findByRef(document, normalizedRef);
        } else if (sel) {
          element = querySelectorDeep(document, sel);
        } else if (idx >= 0) {
          element = findByIndex(document, idx);
        }
        
        if (!element) return { success: false, error: 'Element not found' };
        
        if (!element.checked) {
          element.checked = true;
          element.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return { success: true, checked: true };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 取消勾选复选框
 */
async function uncheckElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        function querySelectorDeep(root, selector) {
          if (!selector) return null;
          let found = null;
          try {
            found = root.querySelector(selector);
          } catch {
            return null;
          }
          if (found) return found;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              found = querySelectorDeep(el.shadowRoot, selector);
              if (found) return found;
            }
          }
          return null;
        }

        function findByRef(root, targetRef) {
          if (!targetRef) return null;
          const direct = root.querySelector(`[data-da-ref="${targetRef}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByRef(el.shadowRoot, targetRef);
              if (found) return found;
            }
          }
          return null;
        }

        function findByIndex(root, targetIndex) {
          if (targetIndex < 0) return null;
          const direct = root.querySelector(`[${clickIdAttr}="${targetIndex}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByIndex(el.shadowRoot, targetIndex);
              if (found) return found;
            }
          }
          return null;
        }

        let element;
        if (refId) {
          const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
          element = findByRef(document, normalizedRef);
        } else if (sel) {
          element = querySelectorDeep(document, sel);
        } else if (idx >= 0) {
          element = findByIndex(document, idx);
        }
        
        if (!element) return { success: false, error: 'Element not found' };
        
        if (element.checked) {
          element.checked = false;
          element.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return { success: true, checked: false };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 按键 - 增强版，对 Enter/Tab/Escape 等键有实际效果
 */
async function pressKey(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { key } = params;
  if (!key) return { success: false, error: 'key is required' };
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (key) => {
        // 解析按键组合（如 Control+a, Shift+Enter）
        const parts = key.split('+');
        const mainKey = parts.pop();
        const modifiers = parts.map(m => m.toLowerCase());
        
        const hasCtrl = modifiers.includes('control') || modifiers.includes('ctrl');
        const hasShift = modifiers.includes('shift');
        const hasAlt = modifiers.includes('alt');
        const hasMeta = modifiers.includes('meta') || modifiers.includes('command') || modifiers.includes('cmd');
        
        // 特殊键映射
        const specialKeys = {
          'enter': 'Enter', 'return': 'Enter',
          'tab': 'Tab', 
          'escape': 'Escape', 'esc': 'Escape',
          'space': ' ', 
          'backspace': 'Backspace', 
          'delete': 'Delete',
          'arrowup': 'ArrowUp', 'arrowdown': 'ArrowDown',
          'arrowleft': 'ArrowLeft', 'arrowright': 'ArrowRight',
          'home': 'Home', 'end': 'End', 
          'pageup': 'PageUp', 'pagedown': 'PageDown',
        };
        
        const normalizedKey = specialKeys[mainKey.toLowerCase()] || mainKey;
        const target = document.activeElement || document.body;
        
        // 构建事件初始化参数
        const eventInit = {
          key: normalizedKey,
          code: normalizedKey.length === 1 ? `Key${normalizedKey.toUpperCase()}` : normalizedKey,
          bubbles: true,
          cancelable: true,
          ctrlKey: hasCtrl,
          shiftKey: hasShift,
          altKey: hasAlt,
          metaKey: hasMeta,
        };
        
        // 设置正确的 keyCode/which（兼容旧代码）
        const keyCodes = {
          'Enter': 13, 'Tab': 9, 'Escape': 27, ' ': 32,
          'Backspace': 8, 'Delete': 46,
          'ArrowUp': 38, 'ArrowDown': 40, 'ArrowLeft': 37, 'ArrowRight': 39,
        };
        if (keyCodes[normalizedKey]) {
          eventInit.keyCode = keyCodes[normalizedKey];
          eventInit.which = keyCodes[normalizedKey];
        }
        
        let actionTaken = 'keyEvent';
        
        // ========== Enter 键特殊处理 ==========
        if (normalizedKey === 'Enter' && !hasCtrl && !hasAlt && !hasMeta) {
          const tagName = target.tagName.toLowerCase();
          
          // 如果是输入框，尝试提交表单或触发搜索
          if (tagName === 'input' || tagName === 'textarea') {
            const inputType = target.type?.toLowerCase() || 'text';
            const form = target.form;
            
            // 搜索框 - 触发 search 事件
            if (inputType === 'search') {
              target.dispatchEvent(new Event('search', { bubbles: true }));
              actionTaken = 'searchEvent';
            }
            
            // 先发送键盘事件（很多网站监听 keydown 来触发搜索）
            const keydownEvent = new KeyboardEvent('keydown', eventInit);
            const keypressEvent = new KeyboardEvent('keypress', eventInit);
            target.dispatchEvent(keydownEvent);
            target.dispatchEvent(keypressEvent);
            
            // 有表单 - 尝试提交
            if (form) {
              // 检查是否有提交按钮
              const submitBtn = form.querySelector('button[type="submit"], input[type="submit"]');
              if (submitBtn) {
                submitBtn.click();
                actionTaken = 'submitButtonClick';
              } else {
                // 尝试找表单内任何可点击的按钮
                const anyBtn = form.querySelector('button:not([type="button"]):not([type="reset"])');
                if (anyBtn) {
                  anyBtn.click();
                  actionTaken = 'formButtonClick';
                } else {
                  // 尝试直接提交
                  const submitEvent = new Event('submit', { bubbles: true, cancelable: true });
                  form.dispatchEvent(submitEvent);
                  actionTaken = 'formSubmitEvent';
                }
              }
              
              target.dispatchEvent(new KeyboardEvent('keyup', eventInit));
              return { success: true, key, action: actionTaken };
            }
            
            // 没有表单 - 尝试找附近的搜索/提交按钮（AJAX 搜索场景）
            // 查找策略：从输入框向上遍历，找到包含输入框和按钮的容器
            let container = target.parentElement;
            let searchBtn = null;
            const maxLevels = 5; // 最多向上查找 5 层
            
            for (let i = 0; i < maxLevels && container && !searchBtn; i++) {
              // 按优先级查找按钮
              searchBtn = container.querySelector([
                // 提交类型的按钮
                'button[type="submit"]',
                'input[type="submit"]',
                // 搜索相关的按钮（aria-label 或 title）
                'button[aria-label*="搜索" i]',
                'button[aria-label*="search" i]',
                'button[title*="搜索" i]',
                'button[title*="search" i]',
                // class 包含 search/submit 的按钮
                'button[class*="search" i]',
                'button[class*="submit" i]',
                // SVG 图标按钮（常见于搜索按钮）
                'button svg[class*="search" i]',
                // 通用按钮（最后手段）
                'button:not([type="button"]):not([type="reset"])'
              ].join(','));
              
              // 如果找到的是 SVG，获取其父按钮
              if (searchBtn && searchBtn.tagName.toLowerCase() === 'svg') {
                searchBtn = searchBtn.closest('button');
              }
              
              container = container.parentElement;
            }
            
            if (searchBtn) {
              searchBtn.click();
              actionTaken = 'searchButtonClick';
              target.dispatchEvent(new KeyboardEvent('keyup', eventInit));
              return { success: true, key, action: actionTaken };
            }
            
            // 如果还是没找到，检查是否有 Enter 键的事件监听器会处理
            // 某些网站（如 Google）会在 keydown/keypress 阶段处理搜索
            // 这种情况下键盘事件已经发送了，直接返回成功
            target.dispatchEvent(new KeyboardEvent('keyup', eventInit));
            return { success: true, key, action: 'keyboardEvent' };
          }
          
          // 如果是按钮，直接点击
          if (tagName === 'button' || (tagName === 'input' && ['button', 'submit'].includes(target.type))) {
            target.click();
            actionTaken = 'buttonClick';
            return { success: true, key, action: actionTaken };
          }
          
          // 如果是链接，触发点击
          if (tagName === 'a') {
            target.click();
            actionTaken = 'linkClick';
            return { success: true, key, action: actionTaken };
          }
        }
        
        // ========== Tab 键特殊处理 ==========
        if (normalizedKey === 'Tab' && !hasCtrl && !hasAlt && !hasMeta) {
          // 获取所有可聚焦元素
          const focusableSelectors = [
            'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
            'select:not([disabled])', 'textarea:not([disabled])',
            '[tabindex]:not([tabindex="-1"])', '[contenteditable="true"]'
          ];
          const focusables = Array.from(document.querySelectorAll(focusableSelectors.join(',')))
            .filter(el => el.offsetParent !== null); // 只保留可见元素
          
          const currentIndex = focusables.indexOf(target);
          if (currentIndex !== -1) {
            const nextIndex = hasShift 
              ? (currentIndex - 1 + focusables.length) % focusables.length
              : (currentIndex + 1) % focusables.length;
            focusables[nextIndex]?.focus();
            actionTaken = 'focusNext';
          }
          return { success: true, key, action: actionTaken };
        }
        
        // ========== Escape 键特殊处理 ==========
        if (normalizedKey === 'Escape') {
          // 尝试关闭模态框
          const modals = document.querySelectorAll('[role="dialog"], [aria-modal="true"], .modal, .popup, .overlay');
          for (const modal of modals) {
            if (modal.offsetParent !== null) { // 可见
              // 找关闭按钮
              const closeBtn = modal.querySelector('[aria-label*="close" i], [aria-label*="关闭"], .close, .close-btn, button[class*="close"]');
              if (closeBtn) {
                closeBtn.click();
                actionTaken = 'closeModal';
                return { success: true, key, action: actionTaken };
              }
            }
          }
          // 如果有 blur，移除焦点
          if (target !== document.body) {
            target.blur();
            actionTaken = 'blur';
          }
        }
        
        // ========== Backspace 键特殊处理 ==========
        if (normalizedKey === 'Backspace' && !hasCtrl && !hasMeta) {
          const tagName = target.tagName.toLowerCase();
          if ((tagName === 'input' || tagName === 'textarea') && !target.readOnly) {
            const start = target.selectionStart || 0;
            const end = target.selectionEnd || 0;
            const value = target.value || '';
            
            if (start === end && start > 0) {
              // 没有选中，删除光标前一个字符
              target.value = value.slice(0, start - 1) + value.slice(end);
              target.selectionStart = target.selectionEnd = start - 1;
            } else if (start !== end) {
              // 有选中，删除选中内容
              target.value = value.slice(0, start) + value.slice(end);
              target.selectionStart = target.selectionEnd = start;
            }
            target.dispatchEvent(new Event('input', { bubbles: true }));
            actionTaken = 'deleteChar';
            return { success: true, key, action: actionTaken };
          }
        }
        
        // ========== 全选 (Ctrl/Cmd+A) ==========
        if (normalizedKey.toLowerCase() === 'a' && (hasCtrl || hasMeta)) {
          const tagName = target.tagName.toLowerCase();
          if (tagName === 'input' || tagName === 'textarea') {
            target.select();
            actionTaken = 'selectAll';
            return { success: true, key, action: actionTaken };
          }
        }
        
        // ========== 通用键盘事件 ==========
        // 发送完整的键盘事件序列
        target.dispatchEvent(new KeyboardEvent('keydown', eventInit));
        target.dispatchEvent(new KeyboardEvent('keypress', eventInit));
        target.dispatchEvent(new KeyboardEvent('keyup', eventInit));
        
        return { success: true, key, action: actionTaken };
      },
      args: [key]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 按住键（不释放）
 */
async function keyDown(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { key } = params;
  if (!key) return { success: false, error: 'key is required' };
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (key) => {
        const parts = key.split('+');
        const mainKey = parts.pop();
        const modifiers = parts.map(p => p.toLowerCase());
        
        const eventInit = {
          bubbles: true,
          cancelable: true,
          ctrlKey: modifiers.includes('control') || modifiers.includes('ctrl'),
          shiftKey: modifiers.includes('shift'),
          altKey: modifiers.includes('alt'),
          metaKey: modifiers.includes('meta') || modifiers.includes('command') || modifiers.includes('cmd'),
        };
        
        const specialKeys = {
          'enter': 'Enter', 'tab': 'Tab', 'escape': 'Escape', 'esc': 'Escape',
          'space': ' ', 'backspace': 'Backspace', 'delete': 'Delete',
          'arrowup': 'ArrowUp', 'arrowdown': 'ArrowDown',
          'arrowleft': 'ArrowLeft', 'arrowright': 'ArrowRight',
          'home': 'Home', 'end': 'End', 'pageup': 'PageUp', 'pagedown': 'PageDown',
        };
        eventInit.key = specialKeys[mainKey.toLowerCase()] || mainKey;
        
        const target = document.activeElement || document.body;
        target.dispatchEvent(new KeyboardEvent('keydown', eventInit));
        
        return { success: true, key };
      },
      args: [key]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 释放键
 */
async function keyUp(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { key } = params;
  if (!key) return { success: false, error: 'key is required' };
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (key) => {
        const parts = key.split('+');
        const mainKey = parts.pop();
        const modifiers = parts.map(p => p.toLowerCase());
        
        const eventInit = {
          bubbles: true,
          cancelable: true,
          ctrlKey: modifiers.includes('control') || modifiers.includes('ctrl'),
          shiftKey: modifiers.includes('shift'),
          altKey: modifiers.includes('alt'),
          metaKey: modifiers.includes('meta') || modifiers.includes('command') || modifiers.includes('cmd'),
        };
        
        const specialKeys = {
          'enter': 'Enter', 'tab': 'Tab', 'escape': 'Escape', 'esc': 'Escape',
          'space': ' ', 'backspace': 'Backspace', 'delete': 'Delete',
          'arrowup': 'ArrowUp', 'arrowdown': 'ArrowDown',
          'arrowleft': 'ArrowLeft', 'arrowright': 'ArrowRight',
          'home': 'Home', 'end': 'End', 'pageup': 'PageUp', 'pagedown': 'PageDown',
        };
        eventInit.key = specialKeys[mainKey.toLowerCase()] || mainKey;
        
        const target = document.activeElement || document.body;
        target.dispatchEvent(new KeyboardEvent('keyup', eventInit));
        
        return { success: true, key };
      },
      args: [key]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 滚动元素到视图
 */
async function scrollIntoView(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  const block = params.block || 'center';
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, blk, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: false, error: 'Element not found' };
        
        element.scrollIntoView({ block: blk, behavior: 'smooth' });
        return { success: true };
      },
      args: [refId, sel, idx, block, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 拖拽元素
 */
async function dragElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { sourceRef, sourceSelector, targetRef, targetSelector } = params;
  const srcIdx = sourceRef ? parseInt(sourceRef.replace(/\D/g, '')) : -1;
  const tgtIdx = targetRef ? parseInt(targetRef.replace(/\D/g, '')) : -1;
  const srcSel = sourceSelector || '';
  const tgtSel = targetSelector || '';
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (srcIdx, srcSel, tgtIdx, tgtSel, clickIdAttr) => {
        let source, target;
        if (srcSel) source = document.querySelector(srcSel);
        else if (srcIdx >= 0) source = document.querySelector(`[${clickIdAttr}="${srcIdx}"]`);
        if (tgtSel) target = document.querySelector(tgtSel);
        else if (tgtIdx >= 0) target = document.querySelector(`[${clickIdAttr}="${tgtIdx}"]`);
        
        if (!source) return { success: false, error: 'Source element not found' };
        if (!target) return { success: false, error: 'Target element not found' };
        
        const srcRect = source.getBoundingClientRect();
        const tgtRect = target.getBoundingClientRect();
        
        const dataTransfer = new DataTransfer();
        
        source.dispatchEvent(new DragEvent('dragstart', { 
          bubbles: true, clientX: srcRect.left, clientY: srcRect.top, dataTransfer 
        }));
        target.dispatchEvent(new DragEvent('dragenter', { 
          bubbles: true, clientX: tgtRect.left, clientY: tgtRect.top, dataTransfer 
        }));
        target.dispatchEvent(new DragEvent('dragover', { 
          bubbles: true, clientX: tgtRect.left, clientY: tgtRect.top, dataTransfer 
        }));
        target.dispatchEvent(new DragEvent('drop', { 
          bubbles: true, clientX: tgtRect.left, clientY: tgtRect.top, dataTransfer 
        }));
        source.dispatchEvent(new DragEvent('dragend', { 
          bubbles: true, clientX: tgtRect.left, clientY: tgtRect.top, dataTransfer 
        }));
        
        return { success: true };
      },
      args: [srcIdx, srcSel, tgtIdx, tgtSel, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 截图
 */
async function takeScreenshot(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };

  const fullPage = params?.fullPage === true || params?.scroll === true;
  const scaleValue = Number(params?.scale);
  const requestedScale = Number.isFinite(scaleValue) && scaleValue > 0 ? scaleValue : undefined;
  
  let debuggerError = '';
  const debuggerResult = await captureTabScreenshotWithDebugger(tab.id, {
    fullPage,
    scale: requestedScale
  });
  if (debuggerResult.success) {
    return debuggerResult;
  }
  debuggerError = debuggerResult.error || '';

  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId || null, { format: 'png' });
    return {
      success: true,
      dataUrl,
      format: 'png',
      method: 'captureVisibleTab',
      fullPage: false,
      scale: 1,
      warning: fullPage
        ? (debuggerError
          ? `Full-page screenshot fallback to viewport: ${debuggerError}`
          : 'Full-page screenshot fallback to viewport.')
        : (requestedScale && requestedScale > 1
          ? `Requested scale ${requestedScale} ignored in captureVisibleTab fallback. ${debuggerError || ''}`.trim()
          : (debuggerError || undefined))
    };
  } catch (error) {
    const fallbackError = error instanceof Error ? error.message : String(error);
    const mergedError = debuggerError
      ? `Debugger screenshot failed (${debuggerError}); captureVisibleTab failed (${fallbackError})`
      : fallbackError;
    return { success: false, error: mergedError };
  }
}

/**
 * 上传文件到 input[type=file] 元素
 * 注意：由于安全限制，无法直接设置文件路径。
 * 此函数触发文件选择对话框，需要用户手动选择文件。
 */
async function uploadFiles(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: false, error: 'Element not found' };
        if (element.tagName !== 'INPUT' || element.type !== 'file') {
          return { success: false, error: 'Element is not a file input' };
        }
        
        // 触发点击打开文件选择对话框
        element.click();
        return { success: true, message: 'File dialog opened. Please select file(s) manually.' };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 保存页面为 PDF
 * 注意：需要 "printing" 权限
 */
async function savePdf(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  try {
    // 使用 Chrome printing API 保存为 PDF
    // 注意：这会打开打印预览对话框，用户需要选择"保存为 PDF"
    await chrome.tabs.sendMessage(tab.id, { action: 'triggerPrint' }).catch(() => {
      // 如果 content script 不存在，直接使用脚本执行
    });
    
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        window.print();
        return { success: true, message: 'Print dialog opened. Select "Save as PDF" to save.' };
      }
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取元素 HTML
 */
async function getElementHtml(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  const outer = params.outer || false;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, outer, clickIdAttr) => {
        function querySelectorDeep(root, selector) {
          if (!selector) return null;
          let found = null;
          try {
            found = root.querySelector(selector);
          } catch {
            return null;
          }
          if (found) return found;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              found = querySelectorDeep(el.shadowRoot, selector);
              if (found) return found;
            }
          }
          return null;
        }

        function findByRef(root, targetRef) {
          if (!targetRef) return null;
          const direct = root.querySelector(`[data-da-ref="${targetRef}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByRef(el.shadowRoot, targetRef);
              if (found) return found;
            }
          }
          return null;
        }

        function findByIndex(root, targetIndex) {
          if (targetIndex < 0) return null;
          const direct = root.querySelector(`[${clickIdAttr}="${targetIndex}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByIndex(el.shadowRoot, targetIndex);
              if (found) return found;
            }
          }
          return null;
        }

        let element;
        if (refId) {
          const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
          element = findByRef(document, normalizedRef);
        } else if (sel) {
          element = querySelectorDeep(document, sel);
        } else if (idx >= 0) {
          element = findByIndex(document, idx);
        }
        
        if (!element) return { success: false, error: 'Element not found' };
        
        return { success: true, html: outer ? element.outerHTML : element.innerHTML };
      },
      args: [refId, sel, idx, outer, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取元素值
 */
async function getElementValue(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        function querySelectorDeep(root, selector) {
          if (!selector) return null;
          let found = null;
          try {
            found = root.querySelector(selector);
          } catch {
            return null;
          }
          if (found) return found;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              found = querySelectorDeep(el.shadowRoot, selector);
              if (found) return found;
            }
          }
          return null;
        }

        function findByRef(root, targetRef) {
          if (!targetRef) return null;
          const direct = root.querySelector(`[data-da-ref="${targetRef}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByRef(el.shadowRoot, targetRef);
              if (found) return found;
            }
          }
          return null;
        }

        function findByIndex(root, targetIndex) {
          if (targetIndex < 0) return null;
          const direct = root.querySelector(`[${clickIdAttr}="${targetIndex}"]`);
          if (direct) return direct;
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) {
              const found = findByIndex(el.shadowRoot, targetIndex);
              if (found) return found;
            }
          }
          return null;
        }

        let element;
        if (refId) {
          const normalizedRef = refId.startsWith('@') ? refId.slice(1) : refId;
          element = findByRef(document, normalizedRef);
        } else if (sel) {
          element = querySelectorDeep(document, sel);
        } else if (idx >= 0) {
          element = findByIndex(document, idx);
        }
        
        if (!element) return { success: false, error: 'Element not found' };
        
        return { success: true, value: element.value ?? '' };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取元素属性
 */
async function getElementAttr(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  const attr = params.attr || '';
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, attrName, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: false, error: 'Element not found' };
        
        return { success: true, value: element.getAttribute(attrName) };
      },
      args: [refId, sel, idx, attr, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取元素数量
 */
async function getElementCount(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { selector } = params;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (sel) => {
        const elements = document.querySelectorAll(sel);
        return { success: true, count: elements.length };
      },
      args: [selector]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 获取元素边界框
 */
async function getElementBox(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: false, error: 'Element not found' };
        
        const rect = element.getBoundingClientRect();
        return { 
          success: true, 
          box: { 
            x: Math.round(rect.x), 
            y: Math.round(rect.y), 
            width: Math.round(rect.width), 
            height: Math.round(rect.height) 
          }
        };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 检查元素是否可见
 */
async function isElementVisible(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: true, visible: false };
        
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        const visible = rect.width > 0 && rect.height > 0 &&
                       style.display !== 'none' && style.visibility !== 'hidden';
        
        return { success: true, visible };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 检查元素是否启用
 */
async function isElementEnabled(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: true, enabled: false };
        
        return { success: true, enabled: !element.disabled };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 检查元素是否勾选
 */
async function isElementChecked(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: true, checked: false };
        
        return { success: true, checked: !!element.checked };
      },
      args: [refId, sel, idx, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 下载页面中的图片（通过 Chrome downloads API）
 */
/**
 * 等待下载完成并获取实际文件名
 */
async function waitForDownloadFilename(downloadId, timeout = 30000) {
  const startTime = Date.now();
  return new Promise((resolve, reject) => {
    const checkDownload = async () => {
      if (Date.now() - startTime > timeout) {
        reject(new Error('Download timeout'));
        return;
      }
      const [item] = await chrome.downloads.search({ id: downloadId });
      if (!item) {
        reject(new Error('Download item not found'));
        return;
      }
      if (item.state === 'complete') {
        // 从完整路径提取文件名
        const filename = item.filename.split('/').pop().split('\\').pop();
        resolve(filename);
      } else if (item.state === 'interrupted') {
        reject(new Error('Download interrupted: ' + (item.error || 'unknown error')));
      } else {
        // 仍在下载中，继续等待
        setTimeout(checkDownload, 100);
      }
    };
    checkDownload();
  });
}

async function downloadImageFromPage(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { url, filename, largest } = params;
  
  try {
    // 如果指定了 URL，直接下载
    if (url) {
      const suggestedFilename = filename || `image_${Date.now()}.png`;
      const downloadId = await chrome.downloads.download({
        url: url,
        filename: suggestedFilename,
        saveAs: false
      });
      const actualFilename = await waitForDownloadFilename(downloadId);
      return { success: true, downloadId, url, filename: actualFilename };
    }
    
    // 否则先获取页面中的图片
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        function findImages(root, results) {
          results = results || [];
          const images = root.querySelectorAll('img');
          for (const img of images) {
            if (img.src && img.src.startsWith('http') && img.width > 50) {
              results.push({ 
                src: img.src, 
                width: img.width, 
                height: img.height
              });
            }
          }
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) findImages(el.shadowRoot, results);
          }
          return results;
        }
        return findImages(document);
      }
    });
    
    const images = results[0]?.result || [];
    if (images.length === 0) {
      return { success: false, error: 'No images found on page' };
    }
    
    // 找到最大的图片
    const targetImage = images.reduce((a, b) => 
      (a.width * a.height > b.width * b.height) ? a : b
    );
    
    // 使用 Chrome downloads API 下载
    const suggestedFilename = filename || `gemini_image_${Date.now()}.png`;
    const downloadId = await chrome.downloads.download({
      url: targetImage.src,
      filename: suggestedFilename,
      saveAs: false
    });
    
    const actualFilename = await waitForDownloadFilename(downloadId);
    
    return { 
      success: true, 
      downloadId,
      url: targetImage.src,
      filename: actualFilename,
      size: { width: targetImage.width, height: targetImage.height }
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 执行预定义的脚本操作（支持 Shadow DOM）
 * 由于 CSP 限制，不能执行任意代码，只能执行预定义的操作
 */
async function evalScript(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const action = params.code || params.action || '';
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (actionType) => {
        // 递归查找 Shadow DOM 中的元素
        function queryShadow(root, selector, results) {
          results = results || [];
          const found = root.querySelectorAll(selector);
          for (const el of found) results.push(el);
          const all = root.querySelectorAll('*');
          for (const el of all) {
            if (el.shadowRoot) queryShadow(el.shadowRoot, selector, results);
          }
          return results;
        }
        
        // 查找 Shadow DOM 中的图片
        function findImages() {
          const results = [];
          function search(root) {
            const images = root.querySelectorAll('img');
            for (const img of images) {
              if (img.src && img.src.startsWith('http') && img.width > 50) {
                results.push({ 
                  src: img.src, 
                  width: img.width, 
                  height: img.height,
                  alt: img.alt || ''
                });
              }
            }
            const all = root.querySelectorAll('*');
            for (const el of all) {
              if (el.shadowRoot) search(el.shadowRoot);
            }
          }
          search(document);
          return results;
        }
        
        // 根据 action 执行不同操作
        if (actionType === 'findImages' || actionType.includes('image') || actionType.includes('img')) {
          return { success: true, images: findImages() };
        }
        
        // 下载图片 - 返回图片信息，由 background script 使用 downloads API 下载
        if (actionType.startsWith('downloadImage:')) {
          const imageUrl = actionType.substring('downloadImage:'.length);
          const images = findImages();
          let targetImage = images.find(img => img.src === imageUrl);
          if (!targetImage && images.length > 0) {
            // 如果没找到精确匹配，选择最大的图片
            targetImage = images.reduce((a, b) => (a.width * a.height > b.width * b.height) ? a : b);
          }
          if (targetImage) {
            // 返回图片信息，由 background script 下载
            return { 
              success: true, 
              _needDownload: true, 
              imageUrl: targetImage.src,
              size: { width: targetImage.width, height: targetImage.height }
            };
          }
          return { success: false, error: 'No image found to download' };
        }
        
        // 下载最大的图片 - 返回图片信息，由 background script 使用 downloads API 下载
        if (actionType === 'downloadLargestImage') {
          const images = findImages();
          if (images.length === 0) {
            return { success: false, error: 'No images found' };
          }
          const largest = images.reduce((a, b) => (a.width * a.height > b.width * b.height) ? a : b);
          // 返回图片信息，由 background script 下载
          return { 
            success: true, 
            _needDownload: true, 
            imageUrl: largest.src,
            size: { width: largest.width, height: largest.height }
          };
        }
        
        // 默认返回页面信息
        return { 
          success: true, 
          message: 'Use action: findImages, downloadLargestImage, or downloadImage:<url>',
          url: window.location.href,
          title: document.title
        };
      },
      args: [action]
    });
    
    const result = results[0]?.result || { success: false, error: 'Script execution failed' };
    
    // 如果需要下载图片，使用 chrome.downloads API（不受 CORS 限制）
    if (result._needDownload && result.imageUrl) {
      try {
        const suggestedFilename = 'gemini_image_' + Date.now() + '.png';
        const downloadId = await chrome.downloads.download({
          url: result.imageUrl,
          filename: suggestedFilename,
          saveAs: false
        });
        
        const actualFilename = await waitForDownloadFilename(downloadId);
        
        return { 
          success: true, 
          downloaded: result.imageUrl, 
          downloadId,
          filename: actualFilename,
          size: result.size
        };
      } catch (downloadError) {
        return { success: false, error: 'Download failed: ' + downloadError.message };
      }
    }
    
    return result;
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 等待
 */
async function waitFor(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { selector, ms, text, timeout = 30000 } = params;
  
  // 等待毫秒数
  if (ms !== undefined) {
    await new Promise(resolve => setTimeout(resolve, ms));
    return { success: true, waited: ms };
  }
  
  // 等待选择器或文本
  const startTime = Date.now();
  const checkInterval = 100;
  
  try {
    while (Date.now() - startTime < timeout) {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (sel, txt) => {
          if (sel) {
            const el = document.querySelector(sel);
            if (el) {
              const rect = el.getBoundingClientRect();
              const style = window.getComputedStyle(el);
              if (rect.width > 0 && rect.height > 0 && style.display !== 'none') {
                return { found: true };
              }
            }
          }
          if (txt) {
            if (document.body.innerText.includes(txt)) {
              return { found: true };
            }
          }
          return { found: false };
        },
        args: [selector, text]
      });
      
      if (results[0]?.result?.found) {
        return { success: true, waited: Date.now() - startTime };
      }
      
      await new Promise(resolve => setTimeout(resolve, checkInterval));
    }
    
    return { success: false, error: 'Wait timeout' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 导航到 URL
 */
async function navigateTo(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const { url } = params;
  
  try {
    await chrome.tabs.update(tab.id, { url });
    return { success: true, url };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 后退
 */
async function goBack() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  try {
    await chrome.tabs.goBack(tab.id);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 前进
 */
async function goForward() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  try {
    await chrome.tabs.goForward(tab.id);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 刷新页面
 */
async function reloadPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  try {
    await chrome.tabs.reload(tab.id);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 新建标签页
 */
async function newTab(params) {
  const { url } = params;
  
  try {
    const tab = await chrome.tabs.create({ url: url || 'about:blank' });
    return { success: true, tabId: tab.id, index: tab.index };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 关闭标签页
 */
async function closeTab(params) {
  const { tabId, index } = params;
  
  try {
    if (tabId) {
      await chrome.tabs.remove(tabId);
    } else if (typeof index === 'number') {
      const tabs = await chrome.tabs.query({});
      if (tabs[index]) {
        await chrome.tabs.remove(tabs[index].id);
      } else {
        return { success: false, error: `Tab index ${index} not found` };
      }
    } else {
      // 关闭当前标签页
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) await chrome.tabs.remove(tab.id);
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * 高亮元素
 */
async function highlightElement(params) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: 'No active tab found' };
  
  const refId = params.ref || '';
  const sel = params.selector || '';
  const idx = params.index ?? -1;
  const duration = params.duration || 2000;
  
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (refId, sel, idx, dur, clickIdAttr) => {
        let element;
        if (refId) element = document.querySelector(`[data-da-ref="${refId}"]`);
        else if (sel) element = document.querySelector(sel);
        else if (idx >= 0) element = document.querySelector(`[${clickIdAttr}="${idx}"]`);
        
        if (!element) return { success: false, error: 'Element not found' };
        
        const originalOutline = element.style.outline;
        const originalOutlineOffset = element.style.outlineOffset;
        
        element.style.outline = '3px solid #3b82f6';
        element.style.outlineOffset = '2px';
        element.scrollIntoView({ block: 'center', behavior: 'smooth' });
        
        setTimeout(() => {
          element.style.outline = originalOutline;
          element.style.outlineOffset = originalOutlineOffset;
        }, dur);
        
        return { success: true };
      },
      args: [refId, sel, idx, duration, CLICK_ID_ATTR]
    });
    return results[0]?.result || { success: false, error: 'Script execution failed' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// ==================== Service Worker 生命周期管理 ====================

// 保持连接的 alarm 名称
const KEEP_ALIVE_ALARM = 'deepagents-keep-alive';

/**
 * 初始化连接和保活机制
 */
function initializeConnection() {
  console.log('[DeepAgents] 初始化连接...');
  connectWebSocket();
  
  // 创建定时器保持 Service Worker 活跃（每 25 秒触发一次）
  chrome.alarms.create(KEEP_ALIVE_ALARM, { periodInMinutes: 0.4 });
}

// Chrome 浏览器启动时
chrome.runtime.onStartup.addListener(() => {
  console.log('[DeepAgents] Chrome 启动，初始化连接');
  initializeConnection();
});

// 扩展安装或更新时
chrome.runtime.onInstalled.addListener((details) => {
  console.log('[DeepAgents] 扩展已安装/更新:', details.reason);
  initializeConnection();
});

// 定时器触发时检查连接
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === KEEP_ALIVE_ALARM) {
    // 检查 WebSocket 连接状态，如果断开则重连
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      console.log('[DeepAgents] 保活检查：连接已断开，尝试重连');
      connectWebSocket();
    }
  }
});

// 标签页激活时确保连接（用户切换标签页）
chrome.tabs.onActivated.addListener(() => {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    console.log('[DeepAgents] 标签页激活，检查连接');
    connectWebSocket();
  }
});

// 启动时连接 WebSocket（Service Worker 首次加载）
initializeConnection();

// 监听来自 popup 或其他组件的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'status') {
    sendResponse({ 
      connected: ws && ws.readyState === WebSocket.OPEN 
    });
  } else if (message.action === 'reconnect') {
    // 支持手动重连
    connectWebSocket();
    sendResponse({ success: true });
  }
  return true;
});

console.log('[DeepAgents] Browser Control 已加载 (v1.0.1)');
